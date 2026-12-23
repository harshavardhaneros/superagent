import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { readFileSync } from "node:fs";
import { encodeRgbPng } from "../../src/image/png.ts";
import { buildImageChecklist, type ApprovedReference } from "../../src/qc/checklist-v2.ts";
import { runDeterministicCalibration } from "../../src/qc/calibration.ts";
import { buildIndependentPacket, qcStillApplies, semanticallySelectable, validateIndependentVerdict, type IndependentVerdict } from "../../src/qc/independent.ts";
import { invalidateDependents } from "../../src/qc/lineage.ts";
import { recordQcMiss } from "../../src/qc/miss.ts";
import { controlledRepairStep } from "../../src/qc/repair.ts";
import { technicalChecks } from "../../src/qc/technical-v2.ts";
import { measureImage } from "../../src/qc/review.ts";
import { projectFixtureSchema, type QcReport } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { VisionReviewError } from "../../src/qc/vision.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/first-light-demo/project.json", "utf8")));
const secret = "UNIQUE_GENERATION_PROMPT_do_not_send_this_sentence_to_the_reviewer";

function reference(partial: Partial<ApprovedReference> & Pick<ApprovedReference, "assetId" | "role">): ApprovedReference {
  return {
    sha256: `sha-${partial.assetId}`,
    approved: true,
    lineage: "current",
    deliverableType: "character_reference_sheet",
    ...partial,
  };
}

const lastLetter = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));

function packetFor(type: "expression_set" | "costume_reference" | "storyboard_frame", references: ApprovedReference[]) {
  const checklist = buildImageChecklist({
    deliverableType: type,
    project: type === "expression_set" ? lastLetter : project,
    entityCode: type === "expression_set" ? "CHAR_KAVYA" : "MIRA",
    shotCode: "SC001_SH010",
    expressionId: type === "expression_set" ? "neutral" : undefined,
    references,
  });
  const bytes = encodeRgbPng(30, 40, () => [140, 100, 80]);
  const measured = measureImage(bytes, "image/png");
  return buildIndependentPacket({
    asset: {
      assetId: "ast_target",
      deliverableType: type,
      width: 30,
      height: 40,
      mimeType: "image/png",
      sha256: "sha-target",
      inputsHash: "hash-target",
      lineage: "current",
      revision: 1,
    },
    references,
    checklist,
    technical: technicalChecks({ measured, aspectRatio: "3:4" }),
    images: [{ label: "generated", mimeType: "image/png" }],
  });
}

function answerAll(packet: ReturnType<typeof packetFor>, overrides: Partial<IndependentVerdict["answers"][number]> & { item: string } = { item: "" }): IndependentVerdict {
  const answers = packet.checklist.filter((entry) => entry.checkable).map((entry) => ({
    item: entry.item,
    mustPass: entry.mustPass,
    answer: "not_visible" as const,
    confidence: 0,
    evidence: `On the labelled target image, ${entry.item} cannot be inspected because the relevant region is outside the frame in this fixture.`,
    ...(entry.item === overrides.item ? overrides : {}),
  }));
  const verdict: IndependentVerdict["verdict"] = answers.some((entry) => entry.mustPass && entry.answer === "fail")
    ? "fail"
    : answers.some((entry) => entry.mustPass && (entry.answer === "not_visible" || entry.confidence < 0.6))
      ? "fail"
      : answers.some((entry) => entry.answer === "fail")
        ? "fix"
        : "pass";
  return { level: "image_asset", targetId: packet.targetId, packetId: packet.packetId, answers, verdict, reviewer: "qc-reviewer" };
}

test("the independent packet keeps approved facts and drops prompts and unapproved references", () => {
  const packet = packetFor("expression_set", [
    reference({ assetId: "ast_front", role: "character_identity", view: "front" }),
    reference({ assetId: "ast_rejected", role: "character_identity", approved: false }),
    reference({ assetId: "ast_old", role: "character_identity", lineage: "stale" }),
  ]);
  const body = JSON.stringify(packet);
  assert.equal(body.includes(secret), false);
  assert.equal(packet.sawGenerationPrompt, false);
  assert.equal(packet.semanticAvailable, false);
  assert.deepEqual(packet.references.map((item) => item.assetId), ["ast_front"]);
  assert.ok(packet.checklist.some((item) => item.item === "character_identity"));
  const costume = buildImageChecklist({
    deliverableType: "costume_reference",
    project,
    entityCode: "MIRA",
    references: [],
  });
  assert.equal(costume.find((item) => item.item === "costume_story_day")?.checkable, true);
  assert.throws(() => buildIndependentPacket({
    asset: packet.asset,
    references: [],
    checklist: packet.checklist,
    technical: packet.technical,
    images: [],
    extra: { metadata: { promptText: secret } },
  }), VisionReviewError);
});

test("a changed asset or a mismatched verdict cannot validate", () => {
  const packet = packetFor("expression_set", [reference({ assetId: "ast_front", role: "character_identity", view: "front" })]);
  const current = { sha256: packet.asset.sha256, inputsHash: packet.asset.inputsHash, lineage: "current" as const };
  const accepted = validateIndependentVerdict({ packet, verdict: answerAll(packet), current });
  assert.equal(accepted.verdict, "fail");
  assert.equal(accepted.approvalWritten, false);
  assert.equal(accepted.semanticallySelectable, false);
  assert.equal(semanticallySelectable({ semanticAvailable: false, verdict: "pass", lineage: "current", applies: true }), false);
  assert.equal(qcStillApplies(packet.asset, { ...current, sha256: "other" }), false);
  assert.throws(() => validateIndependentVerdict({
    packet,
    verdict: answerAll(packet),
    current: { ...current, sha256: "other" },
  }), /changed/);
  const missing = answerAll(packet);
  missing.answers = missing.answers.slice(1);
  assert.throws(() => validateIndependentVerdict({ packet, verdict: missing, current }), /exactly one/);
  const duplicated = answerAll(packet);
  duplicated.answers = [duplicated.answers[0]!, ...duplicated.answers];
  assert.throws(() => validateIndependentVerdict({ packet, verdict: duplicated, current }), /more than one/);
  const unknown = answerAll(packet);
  unknown.answers = [...unknown.answers, { item: "not_a_check", mustPass: true, answer: "fail", confidence: 1, evidence: "This item is not on the checklist." }];
  assert.throws(() => validateIndependentVerdict({ packet, verdict: unknown, current }), /Unknown/);
  const thin = answerAll(packet, { item: "character_identity", evidence: "short" });
  assert.throws(() => validateIndependentVerdict({ packet, verdict: thin, current }), /evidence/);
  const confidence = answerAll(packet, { item: "character_identity", confidence: 2 });
  assert.throws(() => validateIndependentVerdict({ packet, verdict: confidence, current }), /confidence/);
  const contradicted = answerAll(packet);
  contradicted.verdict = "pass";
  assert.throws(() => validateIndependentVerdict({ packet, verdict: contradicted, current }), /contradicts|cannot pass/);
  const seen = answerAll(packet, { item: "character_identity", answer: "pass", confidence: 0.95, evidence: "Same face and hair as the labelled reference image." });
  assert.throws(() => validateIndependentVerdict({ packet, verdict: seen, current }), /Semantic inference has not run/);
  const overLimit = answerAll(packet, { item: "not_blank", answer: "pass", confidence: 1, evidence: "The frame is not blank." });
  const failedBlank = { ...packet, technical: packet.technical.map((entry) => entry.item === "not_blank" ? { ...entry, result: "fail" as const } : entry) };
  assert.throws(() => validateIndependentVerdict({ packet: failedBlank, verdict: overLimit, current }), /cannot pass/);
  const wrongReviewer = { ...answerAll(packet), reviewer: "image-qc-reviewer" as "qc-reviewer" };
  assert.throws(() => validateIndependentVerdict({ packet, verdict: wrongReviewer, current }), /qc-reviewer/);
});

test("technical measurements stay on the CPU and name their limits", () => {
  const portrait = measureImage(encodeRgbPng(30, 40, (x, y) => [(x * 8) % 256, (y * 6) % 256, 40]), "image/png");
  const checks = technicalChecks({ measured: portrait, aspectRatio: "3:4", sceneMean: { r: 40, g: 80, b: 120 } });
  assert.equal(checks.find((item) => item.item === "image_readable")?.result, "pass");
  assert.equal(checks.find((item) => item.item === "aspect_ratio")?.result, "pass");
  assert.equal(checks.find((item) => item.item === "not_blank")?.result, "pass");
  const blank = technicalChecks({ measured: measureImage(encodeRgbPng(8, 8, () => [10, 10, 10]), "image/png"), aspectRatio: "1:1" });
  assert.equal(blank.find((item) => item.item === "not_blank")?.result, "fail");
  const broken = technicalChecks({ measured: measureImage(Buffer.from("not an image"), "image/png"), aspectRatio: "3:4" });
  assert.equal(broken.find((item) => item.item === "image_readable")?.result, "fail");
  assert.equal(broken.find((item) => item.item === "no_unwanted_text")?.result, "unavailable");
});

test("the repair controller does not spend a call unless execution and budget both allow it", () => {
  const base = {
    verdict: "fail" as const,
    completedAttempts: 1,
    maxAttempts: 4,
    sameRequestRepeated: false,
    promptRevised: false,
    editConfigured: false,
    alternativeModelConfigured: false,
    responseLost: false,
  };
  const held = controlledRepairStep(base);
  assert.equal(held.action, "repeat_same_request");
  assert.equal(held.callProvider, false);
  const lost = controlledRepairStep({ ...base, responseLost: true, executionAuthorized: true });
  assert.equal(lost.action, "needs_person");
  assert.equal(lost.callProvider, false);
  const switched = controlledRepairStep({ ...base, sameRequestRepeated: true, promptRevised: true, executionAuthorized: true });
  assert.equal(switched.action, "targeted_edit");
  assert.equal(switched.callProvider, false);
  const blocked = controlledRepairStep({ ...base, executionAuthorized: true, budgetBlocked: true });
  assert.equal(blocked.action, "needs_person");
  assert.equal(blocked.callProvider, false);
});

test("only descendants of a changed reference go stale, and the old verdict does not follow the new bytes", () => {
  const assets = [
    { assetId: "front", referenceAssetIds: [], lineage: "current" as const },
    { assetId: "expression", referenceAssetIds: ["front"], lineage: "current" as const },
    { assetId: "costume", referenceAssetIds: ["expression"], lineage: "current" as const },
    { assetId: "other", referenceAssetIds: ["location"], lineage: "current" as const },
  ];
  const next = invalidateDependents(assets, ["front"]);
  assert.equal(next.find((item) => item.assetId === "front")?.lineage, "current");
  assert.equal(next.find((item) => item.assetId === "expression")?.lineage, "stale");
  assert.equal(next.find((item) => item.assetId === "costume")?.lineage, "stale");
  assert.equal(next.find((item) => item.assetId === "other")?.lineage, "current");
  assert.equal(qcStillApplies({ sha256: "a", inputsHash: "h" }, { sha256: "b", inputsHash: "h", lineage: "current" }), false);
});

test("a QC miss is recorded without becoming a pass", () => {
  const directory = mkdtempSync(join(tmpdir(), "eros-qc-miss-"));
  const miss = recordQcMiss(directory, {
    assetId: "ast_target",
    packetId: "packet",
    item: "mark_side",
    description: "The mark was on the wrong own side.",
    cause: "reviewer_judgment",
    correctiveAction: "Require own-side evidence before a side item can pass.",
    regressionTest: "tests/unit/qc-v2.test.ts",
  });
  assert.equal(miss.cause, "reviewer_judgment");
  const lines = readFileSync(join(directory, "qc-misses.jsonl"), "utf8").trim().split("\n");
  assert.equal(lines.length, 1);
});

test("deterministic calibration stays separate from semantic review", () => {
  const report = runDeterministicCalibration();
  assert.equal(report.semanticTargetMet, false);
  assert.equal(report.semanticImagesInspected, 0);
  for (const category of ["mirrored_mole", "extra_person", "incorrect_palette", "unwanted_text", "incorrect_eyeline"]) {
    assert.equal(report.cases.find((item) => item.category === category)?.detected, true);
  }
  assert.ok(report.unscored.includes("wrong_costume"));
  assert.ok(report.unscored.includes("age_appearance"));
});

test("storyboard and costume checklists name their facts", () => {
  const storyboard = buildImageChecklist({
    deliverableType: "storyboard_frame",
    project,
    entityCode: "MIRA",
    shotCode: "SC001_SH010",
    references: [reference({ assetId: "ast_scene", role: "scene_key", deliverableType: "scene_key" })],
  });
  assert.ok(storyboard.some((item) => item.item === "storyboard_eyeline" && item.expected.includes("phone")));
  assert.equal(storyboard.find((item) => item.item === "storyboard_scene_light")?.checkable, true);
  const costume = buildImageChecklist({
    deliverableType: "costume_reference",
    project,
    entityCode: "MIRA",
    references: [reference({ assetId: "ast_costume", role: "approved_costume", deliverableType: "costume_reference" })],
  });
  assert.match(costume.find((item) => item.item === "costume_story_day")?.expected ?? "", /MIRA_DAY_01/);
});

test("lineage invalidation persists only the affected asset records", () => {
  const root = mkdtempSync(join(tmpdir(), "eros-qc-lineage-"));
  const store = new FileAssetStore(root);
  const qc = (assetId: string): QcReport => ({
    assetId,
    verdict: "needs_person",
    answers: [],
    reviewer: "image-qc-reviewer",
    sawGenerationPrompt: false,
    createdAt: "2026-12-14T00:00:00.000Z",
  });
  const png = encodeRgbPng(4, 4, () => [1, 2, 3]);
  const save = (entity: string, references: string[]) => store.saveAsset({
    projectId: "LINEAGE_TEST",
    deliverableType: "expression_set",
    entityCode: entity,
    promptVersion: "1.2.0",
    recipeId: "expression_set",
    modelId: "gemini-nano-banana-3",
    referenceAssetIds: references,
    width: 4,
    height: 4,
    mimeType: "image/png",
    bytes: png,
    inputsHash: `hash-${entity}-${references.join(",")}`,
    qcStatus: "needs_person",
    revision: 1,
    promptText: "Stored generation text that the reviewer packet must not copy into a verdict.",
  }, qc("pending"), "test");
  const front = save("FRONT", []);
  const expression = save("EXPR", [front.assetId]);
  const unrelated = save("OTHER", ["ast_location"]);
  store.invalidateDependentsOf("LINEAGE_TEST", [front.assetId]);
  assert.equal(store.getAsset("LINEAGE_TEST", front.assetId).lineage, "current");
  assert.equal(store.getAsset("LINEAGE_TEST", expression.assetId).lineage, "stale");
  assert.equal(store.getAsset("LINEAGE_TEST", unrelated.assetId).lineage, "current");
});
