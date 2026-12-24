import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { encodeRgbPng, patternedPng } from "../../src/image/png.ts";
import { assessStoredImage } from "../../src/qc/enforce.ts";
import { initRepairLadder, readRepairLadder, repairSlotKey, writeRepairLadder } from "../../src/qc/repair-ladder-store.ts";
import { nextRepairPlan, STILL_IMAGE_REPAIR_POLICY } from "../../src/qc/repair-ladder.ts";
import { controlledRepairStep } from "../../src/qc/repair.ts";
import { ensureRepairLadderForSlot } from "../../src/qc/seed-repair-ladder.ts";
import { recordCreativeAcceptance } from "../../src/review/creative-acceptance.ts";
import { projectFixtureSchema, type ImageRequest, type ImageResponse, type QcReport } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { advancePipeline } from "../../src/workflows/advance.ts";
import type { WorkflowVisionReviewRequest } from "../../src/qc/workflow-vision-reviewer.ts";
import { runReferenceSheet, runRepairLadderForSlot } from "../../src/workflows/run.ts";
import { mockSemanticEvidenceForItem } from "../helpers/v2-simple-semantic-mock.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));

function refPassPng(): Buffer {
  return patternedPng(864, 1152);
}

function watermarkPng(): Buffer {
  return encodeRgbPng(864, 1152, (x, y) => {
    if (x > 854 && y > 1142) return (x + y) % 2 ? [0, 0, 0] : [240, 240, 240];
    return [175, 175, 175];
  });
}

const TECH = ["image_readable", "aspect_ratio", "not_blank", "no_unwanted_text", "no_watermark"] as const;

function passTech(): QcReport["answers"] {
  return TECH.map((item) => ({ item, mustPass: true, answer: "pass" as const, evidence: "Technical check passed.", source: "deterministic" as const }));
}

function saveDesign(store: FileAssetStore) {
  const bytes = patternedPng(768, 1024);
  const asset = store.saveAsset({
    projectId: project.projectId,
    deliverableType: "character_design",
    entityCode: "CHAR_KAVYA",
    promptVersion: "1.0.0",
    recipeId: "character_face",
    modelId: "gemini-nano-banana-3",
    referenceAssetIds: [],
    width: 768,
    height: 1024,
    mimeType: "image/png",
    bytes,
    inputsHash: "design-seed",
    qcStatus: "pass",
    revision: 1,
    promptText: "offline design",
    designOptionId: "test",
  }, { assetId: "pending", verdict: "pass", answers: passTech(), reviewer: "qc-reviewer", sawGenerationPrompt: false, createdAt: new Date().toISOString() }, "test");
  store.setApproval(project.projectId, asset.assetId, { state: "approved", by: "alice", at: new Date().toISOString(), channel: "studio", approvedSha256: asset.sha256, decisionKind: "qc_pass" });
  return asset;
}

function tools(generate: (attempt: number) => Buffer) {
  let attempt = 0;
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "ll-repair-")));
  const deps = {
    store,
    provider: {
      id: "nano-banana" as const,
      modelId: "gemini-nano-banana-3",
      mock: true,
      async generate(request: ImageRequest): Promise<ImageResponse> {
        attempt += 1;
        return {
          modelId: "gemini-nano-banana-3",
          mimeType: "image/png",
          bytes: generate(attempt),
          referenceAssetIds: request.references.map((r) => r.assetId),
        };
      },
    },
    imageSize: "1K" as const,
    semanticReviewer: async (input: WorkflowVisionReviewRequest) => ({
      runtimeReady: true,
      instruction: "mock-qc",
      answers: input.checklist
        .filter((row) => row.checkable && row.kind !== "technical")
        .map((row) => ({
          item: row.item,
          answer: "pass" as const,
          evidence: mockSemanticEvidenceForItem(row.item),
          confidence: 0.95,
        })),
    }),
  };
  return { deps, store, attempts: () => attempt };
}

test("1. Initial generation passes QC; no repair ladder entries beyond pass", async () => {
  const { deps, store } = tools(() => refPassPng());
  const design = saveDesign(store);
  const result = await runReferenceSheet({
    project,
    characterCode: "CHAR_KAVYA",
    identityAssetId: design.assetId,
    views: ["front"],
    authorizeRepair: true,
    maxAttempts: 4,
  }, deps);
  assert.equal(result.assets[0]?.qcStatus, "pass");
  const ladder = readRepairLadder(store.projectDir(project.projectId), repairSlotKey("CHAR_KAVYA", "front", "character_reference_sheet"));
  assert.equal(ladder?.phase, "qc_passed");
  assert.equal(ladder?.completedAttempts, 1);
});

test("2–7. Watermark fail then targeted regenerations until pass or cap", async () => {
  const { deps, store, attempts } = tools((n) => (n < 3 ? watermarkPng() : refPassPng()));
  const design = saveDesign(store);
  const result = await runReferenceSheet({
    project,
    characterCode: "CHAR_KAVYA",
    identityAssetId: design.assetId,
    views: ["three_quarter"],
    authorizeRepair: true,
    maxAttempts: 3,
  }, deps);
  const ladder = readRepairLadder(store.projectDir(project.projectId), repairSlotKey("CHAR_KAVYA", "three_quarter", "character_reference_sheet"));
  assert.ok(ladder);
  assert.ok(ladder!.completedAttempts >= 2);
  assert.ok(attempts() <= 3);
  assert.equal(ladder!.patchSupported, false);
  assert.equal(result.assets.at(-1)?.qcStatus, "pass", JSON.stringify(ladder?.entries));
  assert.ok(ladder!.entries.some((e) => e.repairAction === "revise_prompt_or_references"));
  assert.equal(ladder!.entries.some((e) => e.repairAction === "repeat_same_request"), false);
});

test("5. Targeted patch unsupported is explicit in policy", () => {
  assert.equal(STILL_IMAGE_REPAIR_POLICY.targetedPatchSupported, false);
  const plan = controlledRepairStep({
    verdict: "fail",
    completedAttempts: 3,
    maxAttempts: 4,
    sameRequestRepeated: true,
    promptRevised: true,
    editConfigured: false,
    alternativeModelConfigured: false,
    responseLost: false,
    executionAuthorized: true,
    targetedRegenOnly: false,
  });
  assert.equal(plan.action, "targeted_edit");
  assert.equal(plan.callProvider, false);
});

test("8–10. Repair history lists versions; pass enables approval eligibility", async () => {
  const { deps, store } = tools((n) => (n < 3 ? watermarkPng() : refPassPng()));
  const design = saveDesign(store);
  await runReferenceSheet({ project, characterCode: "CHAR_KAVYA", identityAssetId: design.assetId, views: ["back"], authorizeRepair: true, maxAttempts: 4 }, deps);
  const ladder = readRepairLadder(store.projectDir(project.projectId), repairSlotKey("CHAR_KAVYA", "back", "character_reference_sheet"));
  assert.ok((ladder?.entries.length ?? 0) >= 3);
  const latest = store.getAsset(project.projectId, ladder!.entries.at(-1)!.assetId);
  assert.equal(latest.qcStatus, "pass");
});

test("12. Seed ladder for existing failure without rewriting qc.json", () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "ll-repair-")));
  const design = saveDesign(store);
  const failBytes = watermarkPng();
  const asset = store.saveAsset({
    projectId: project.projectId,
    deliverableType: "character_reference_sheet",
    entityCode: "CHAR_KAVYA",
    view: "three_quarter",
    parentAssetId: design.assetId,
    referenceAssetIds: [design.assetId],
    promptVersion: "1.0.0",
    recipeId: "character_reference_sheet",
    modelId: "gemini-nano-banana-3",
    width: 864,
    height: 1152,
    mimeType: "image/png",
    bytes: failBytes,
    inputsHash: "kavya-3q-seed",
    qcStatus: "fail",
    revision: 1,
    promptText: "offline reference",
  }, {
    assetId: "pending",
    verdict: "fail",
    answers: [...passTech(), { item: "no_watermark", mustPass: true, answer: "fail", evidence: "A high-contrast mark was measured in a corner.", source: "deterministic" }],
    reviewer: "qc-reviewer",
    sawGenerationPrompt: false,
    createdAt: new Date().toISOString(),
  }, "test");
  const qcBefore = readFileSync(join(store.projectDir(project.projectId), "assets", asset.assetId, "qc.json"), "utf8");
  const ladder = ensureRepairLadderForSlot(store, project.projectId, "CHAR_KAVYA", "three_quarter");
  const qcAfter = readFileSync(join(store.projectDir(project.projectId), "assets", asset.assetId, "qc.json"), "utf8");
  assert.equal(qcBefore, qcAfter);
  assert.equal(ladder.entries[0]?.assetId, asset.assetId);
  assert.equal(ladder.phase, "repair_eligible");
});

test("12b. Seeding a slot whose ladder already has history returns that ladder unchanged", async () => {
  const { deps, store } = tools((n) => (n < 2 ? watermarkPng() : refPassPng()));
  const design = saveDesign(store);
  await runReferenceSheet({ project, characterCode: "CHAR_KAVYA", identityAssetId: design.assetId, views: ["three_quarter"], authorizeRepair: true, maxAttempts: 3 }, deps);
  const projectDir = store.projectDir(project.projectId);
  const key = repairSlotKey("CHAR_KAVYA", "three_quarter", "character_reference_sheet");
  const before = readRepairLadder(projectDir, key);
  assert.ok((before?.entries.length ?? 0) >= 2);
  const seeded = ensureRepairLadderForSlot(store, project.projectId, "CHAR_KAVYA", "three_quarter");
  assert.deepEqual(seeded.entries, before!.entries);
  assert.equal(readRepairLadder(projectDir, key)?.completedAttempts, before!.completedAttempts);
});

test("17. Hard watermark failure cannot be creatively accepted", () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "ll-repair-")));
  const design = saveDesign(store);
  const asset = store.saveAsset({
    projectId: project.projectId,
    deliverableType: "character_reference_sheet",
    entityCode: "CHAR_KAVYA",
    view: "profile",
    parentAssetId: design.assetId,
    referenceAssetIds: [design.assetId],
    promptVersion: "1.0.0",
    recipeId: "character_reference_sheet",
    modelId: "gemini-nano-banana-3",
    width: 768,
    height: 1024,
    mimeType: "image/png",
    bytes: watermarkPng(),
    inputsHash: "wm",
    qcStatus: "fail",
    revision: 1,
    promptText: "offline",
  }, { assetId: "p", verdict: "fail", answers: [...passTech(), { item: "no_watermark", mustPass: true, answer: "fail", evidence: "mark", source: "deterministic" }], reviewer: "qc-reviewer", sawGenerationPrompt: false, createdAt: new Date().toISOString() }, "t");
  store.writeIndependentQc(project.projectId, asset.assetId, JSON.parse(readFileSync(join(store.projectDir(project.projectId), "assets", asset.assetId, "qc.json"), "utf8")), {
    assetId: asset.assetId, sha256: asset.sha256, inputsHash: asset.inputsHash, packetId: `pkt_${asset.assetId}`, lineage: "current", verdict: "fail", semanticAvailable: true, semanticallySelectable: false, storedReviewer: "qc-reviewer", independentReviewer: "qc-reviewer", sawGenerationPrompt: false, approvalWritten: false,
  });
  assert.throws(() => recordCreativeAcceptance(store, { projectId: project.projectId, project, assetId: asset.assetId, reviewer: "alice", reason: "Bypass watermark.", acknowledgedItemIds: ["no_watermark"] }));
});

test("6–7. All watermark failures exhaust ladder with unsupported patch recorded", async () => {
  const { deps, store, attempts } = tools(() => watermarkPng());
  const design = saveDesign(store);
  await runReferenceSheet({
    project,
    characterCode: "CHAR_KAVYA",
    identityAssetId: design.assetId,
    views: ["profile"],
    authorizeRepair: true,
    maxAttempts: 3,
  }, deps);
  const ladder = readRepairLadder(store.projectDir(project.projectId), repairSlotKey("CHAR_KAVYA", "profile", "character_reference_sheet"));
  assert.equal(attempts(), 3);
  assert.equal(ladder?.phase, "repair_exhausted");
  assert.ok(ladder!.entries.every((e) => e.repairAction === "initial" || e.repairAction === "revise_prompt_or_references"));
  assert.equal(ladder!.entries.some((e) => e.repairAction === "unsupported_patch"), false);
  const lastAsset = store.getAsset(project.projectId, ladder!.entries.at(-1)!.assetId);
  // The Last Letter uses lookDevApprovalGate "g1_only": after Gate 1 nothing is parked for a person.
  // At the cap the image stays failed, but its workflow state resolves to "clear".
  assert.equal(lastAsset.qcStatus, "fail");
  assert.equal(lastAsset.workflowState, "clear");
});

function offlineSemanticDeps() {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "ll-repair-")));
  let calls = 0;
  const deps = {
    store,
    provider: {
      id: "nano-banana" as const,
      modelId: "gemini-nano-banana-3",
      mock: true,
      async generate(request: ImageRequest): Promise<ImageResponse> {
        calls += 1;
        return { modelId: "gemini-nano-banana-3", mimeType: "image/png", bytes: watermarkPng(), referenceAssetIds: request.references.map((r) => r.assetId) };
      },
    },
    imageSize: "1K" as const,
    semanticReviewer: async () => ({ runtimeReady: false, instruction: "offline", answers: [] }),
  };
  return { deps, store, calls: () => calls };
}

test("13. Missing semantic QC does not trigger repair as definitive failure (per-asset approval gate)", async () => {
  const perAsset = { ...project, lookDevApprovalGate: "per_asset" as const };
  const { deps, store, calls } = offlineSemanticDeps();
  const design = saveDesign(store);
  const result = await runReferenceSheet({ project: perAsset, characterCode: "CHAR_KAVYA", identityAssetId: design.assetId, views: ["front"], authorizeRepair: true, maxAttempts: 4 }, deps);
  const ladder = readRepairLadder(store.projectDir(project.projectId), repairSlotKey("CHAR_KAVYA", "front", "character_reference_sheet"));
  assert.equal(result.assets[0]?.qcStatus, "fail");
  assert.equal(calls(), 1);
  assert.equal(ladder?.phase, "needs_person");
  assert.equal(ladder?.completedAttempts, 1);
  assert.equal(ladder?.entries.length, 1);
});

test("13b. Under g1_only, a failing view with missing semantic QC is repaired to the 3-attempt cap, never parked", async () => {
  const { deps, store, calls } = offlineSemanticDeps();
  const design = saveDesign(store);
  const result = await runReferenceSheet({ project, characterCode: "CHAR_KAVYA", identityAssetId: design.assetId, views: ["front"], authorizeRepair: true, maxAttempts: 4 }, deps);
  const ladder = readRepairLadder(store.projectDir(project.projectId), repairSlotKey("CHAR_KAVYA", "front", "character_reference_sheet"));
  assert.equal(result.assets.at(-1)?.qcStatus, "fail");
  assert.equal(calls(), 3, "requested maxAttempts 4 is capped at 3");
  assert.equal(ladder?.phase, "repair_exhausted");
  assert.equal(ladder?.completedAttempts, 3);
  const lastAsset = store.getAsset(project.projectId, ladder!.entries.at(-1)!.assetId);
  assert.equal(lastAsset.workflowState, "clear");
});

test("15–16. Concurrent repair rejected while inFlight", async () => {
  const { deps, store } = tools(() => watermarkPng());
  saveDesign(store);
  const projectDir = store.projectDir(project.projectId);
  const ladder = initRepairLadder({
    projectId: project.projectId,
    projectDir,
    characterCode: "CHAR_KAVYA",
    view: "front",
    maxAttempts: 4,
    patchSupported: false,
  });
  writeRepairLadder(projectDir, { ...ladder, inFlight: true, phase: "repair_generating", completedAttempts: 1 });
  await assert.rejects(() => runRepairLadderForSlot(deps, project, "CHAR_KAVYA", "front", { authorizeRepair: true }));
});

test("12. Ambiguous provider responseLost does not auto-retry generation", async () => {
  const { deps, store, attempts } = tools(() => refPassPng());
  const design = saveDesign(store);
  const result = await runReferenceSheet({
    project,
    characterCode: "CHAR_KAVYA",
    identityAssetId: design.assetId,
    views: ["front"],
    authorizeRepair: true,
    maxAttempts: 4,
    responseLost: true,
  }, deps);
  assert.equal(attempts(), 0);
  assert.equal(result.assets.length, 0);
  assert.match(result.message, /lost/i);
});

test("20. Advance still does not touch Arjun when only Kavya repairs", async () => {
  const { deps, store } = tools(() => refPassPng());
  const design = saveDesign(store);
  await advancePipeline(deps, project, "CHAR_KAVYA");
  assert.equal(store.listAssets(project.projectId).filter((a) => a.deliverableType === "character_reference_sheet" && a.entityCode === "CHAR_ARJUN").length, 0);
  void design;
});