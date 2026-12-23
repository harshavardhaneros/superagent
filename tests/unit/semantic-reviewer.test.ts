import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { patternedPng } from "../../src/image/png.ts";
import { assessStoredImage, productionEligibility, SEMANTIC_PRODUCTION_ELIGIBILITY, readQcEvaluation } from "../../src/qc/enforce.ts";
import { buildImageChecklist, type IndependentChecklistItem } from "../../src/qc/checklist-v2.ts";
import { cpuCacheFailures, linkedGpuLibraries, sha256File } from "../../src/qc/llama-runtime.ts";
import { mtmdArguments } from "../../src/qc/llama-cpp-client.ts";
import { attachChecklistId, collectSemanticAnswers, orderedRequests, parseReviewerJson, parseSingleItemResponse, reviewerInstruction, sanitizeMarkSideResponse, semanticItems, singleItemInstruction } from "../../src/qc/semantic-reviewer.ts";
import { compareMarkSides, describeCheekMark, flipHorizontal, SCREEN_SIDES, viewerSide } from "../../src/qc/mark-view.ts";
import { calibrationCases, renderCase } from "../fixtures/semantic-qc/scene.ts";
import { projectFixtureSchema, qcReportSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { runCharacterDesign } from "../../src/workflows/run.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/first-light-demo/project.json", "utf8")));
const canary = "UNIQUE_GENERATION_PROMPT_SENTENCE that must stay out of QC.";

function identityItem(id: string): IndependentChecklistItem {
  return {
    item: id,
    description: `Visible check ${id}.`,
    expected: "The pictured fact is visible.",
    source: "character card",
    mustPass: true,
    checkable: true,
    kind: "identity",
    referenceAssetIds: ["ref-1"],
  };
}

test("the reviewer instruction lists checklist ids and excludes the generation prompt", () => {
  const items = [identityItem("identity_matches_reference"), identityItem("mark_side")];
  const legacy = reviewerInstruction(items);
  assert.equal(legacy.includes("identity_matches_reference"), true);
  assert.equal(legacy.includes(canary), false);
  const current = singleItemInstruction({ ...items[1]!, description: "The cheek mark matches the reference.", expected: "The mark is on the same screen side." });
  assert.equal(current.includes("mark_side"), false);
  assert.equal(current.includes('"item"'), false);
  assert.equal(current.includes("Screen-left"), true);
  assert.equal(semanticItems([items[0]!, { ...items[0]!, item: "not_blank", kind: "technical" }]).length, 1);
});

test("the mtmd request sends comma-separated images and no generation prompt", () => {
  const instruction = reviewerInstruction([identityItem("mark_side")]);
  const args = mtmdArguments({
    model: "models/qwen3-vl-8b/Qwen3VL-8B-Instruct-Q4_K_M.gguf",
    projector: "models/qwen3-vl-8b/mmproj-Qwen3VL-8B-Instruct-Q8_0.gguf",
    images: ["/tmp/generated.png", "/tmp/reference.png"],
    prompt: instruction,
  });
  assert.equal(args.includes("--image"), true);
  assert.equal(args.includes("/tmp/generated.png,/tmp/reference.png"), true);
  assert.equal(args.filter((arg) => arg === "--image").length, 1);
  assert.equal(args.includes("-ngl"), true);
  assert.equal(args[args.indexOf("-ngl") + 1], "0");
  assert.equal(args.includes(canary), false);
  assert.equal(args.includes(instruction), true);
});

test("reviewer JSON must be complete, unique, evidenced, and confident", () => {
  const ids = ["identity_matches_reference", "mark_side"];
  const good = parseReviewerJson(JSON.stringify({
    items: [
      { item: "identity_matches_reference", answer: "pass", evidence: "The face shape matches the reference.", confidence: 0.91 },
      { item: "mark_side", answer: "not_visible", evidence: "The cheek is turned away.", confidence: 0.12 },
    ],
  }), ids);
  assert.equal(good.length, 2);
  assert.throws(() => parseReviewerJson(JSON.stringify({ items: [good[0], good[0]] }), ids), /Duplicate/);
  assert.throws(() => parseReviewerJson(JSON.stringify({ items: [{ item: "unknown_item", answer: "pass", evidence: "Something visible here.", confidence: 0.5 }] }), ids), /Unknown/);
  assert.throws(() => parseReviewerJson(JSON.stringify({ items: [{ item: "identity_matches_reference", answer: "pass", evidence: "short", confidence: 0.5 }] }), ["identity_matches_reference"]), /Missing evidence/);
  assert.throws(() => parseReviewerJson(JSON.stringify({ items: [{ item: "identity_matches_reference", answer: "pass", evidence: "The face is visible.", confidence: 2 }] }), ["identity_matches_reference"]), /Invalid confidence/);
  assert.throws(() => parseReviewerJson("not json", ids), /not JSON/);
});

test("a mocked runtime response is validated and does not approve or enable eligibility", async () => {
  const root = new FileAssetStore(mkdtempSync(join(tmpdir(), "eros-semantic-")));
  const bytes = patternedPng();
  const saved = root.saveAsset({
    projectId: project.projectId,
    deliverableType: "character_design",
    entityCode: "MIRA",
    promptVersion: "1.2.0",
    recipeId: "character_face",
    modelId: "gemini-nano-banana-3",
    referenceAssetIds: [],
    width: 64,
    height: 80,
    mimeType: "image/png",
    bytes,
    inputsHash: "semantic-mock",
    qcStatus: "needs_person",
    revision: 1,
    promptText: canary,
  }, { assetId: "pending", verdict: "needs_person", answers: [], reviewer: "image-qc-reviewer", sawGenerationPrompt: false, createdAt: "2026-12-14T00:00:00.000Z" }, "test");
  const checklist = buildImageChecklist({ deliverableType: "character_design", project, entityCode: "MIRA", references: [] });
  const items = semanticItems(checklist);
  const collected = await collectSemanticAnswers({
    checklist,
    images: [bytes],
    forbiddenText: canary,
    inspect: async () => ({ state: "available", detail: "mock" }),
    run: async (prompt) => {
      assert.equal(prompt.includes(canary), false);
      return {
        stdout: JSON.stringify({ answer: "not_visible", evidence: "The age cue is not visible in the painted sample; the face region is too small to inspect.", confidence: 0.2 }),
        durationMs: 5,
        peakRssKiB: 1,
      };
    },
  });
  assert.equal(collected.runtimeReady, true);
  assert.equal(collected.instruction.includes(canary), false);
  const assessed = assessStoredImage({
    asset: saved,
    bytes,
    project,
    aspectRatio: "3:4",
    references: [],
    generationPrompt: canary,
    semanticAnswers: collected.answers,
    semanticRuntimeReady: collected.runtimeReady,
  });
  assert.equal(JSON.stringify(assessed.packet).includes(canary), false);
  assert.equal(assessed.evaluation.approvalWritten, false);
  assert.equal(assessed.evaluation.semanticallySelectable, false);
  assert.equal(assessed.report.reviewer, "qc-reviewer");
  assert.equal(assessed.report.verdict === "pass", false);
  const asset = root.writeIndependentQc(project.projectId, saved.assetId, assessed.report, assessed.evaluation);
  assert.equal(asset.approval.state, "pending");
  const report = qcReportSchema.parse(JSON.parse(readFileSync(join(root.projectDir(project.projectId), "assets", asset.assetId, "qc.json"), "utf8")));
  assert.equal(report.sawGenerationPrompt, false);
  const eligibility = productionEligibility({ asset, evaluation: readQcEvaluation(root.projectDir(project.projectId), asset.assetId), requireHumanApproval: false });
  assert.equal(eligibility.productionEligible, false);
  assert.equal(SEMANTIC_PRODUCTION_ELIGIBILITY, false);
});

test("runtime, timeout, and invalid responses stay not visible and do not retry", async () => {
  const checklist = [identityItem("mark_side")];
  const down = await collectSemanticAnswers({
    checklist,
    images: [Buffer.from("png")],
    inspect: async () => ({ state: "runtime_unavailable", detail: "missing" }),
    run: async () => { throw new Error("should not run"); },
  });
  assert.equal(down.runtimeReady, false);
  assert.equal(down.answers[0]?.answer, "not_visible");
  const timeout = await collectSemanticAnswers({
    checklist,
    images: [Buffer.from("png")],
    inspect: async () => ({ state: "available", detail: "mock" }),
    run: async () => { throw new Error("llama-mtmd-cli timed out."); },
  });
  assert.equal(timeout.runtimeState, "inference_timeout");
  assert.equal(timeout.runtimeReady, false);
  const invalid = await collectSemanticAnswers({
    checklist,
    images: [Buffer.from("png")],
    inspect: async () => ({ state: "available", detail: "mock" }),
    run: async () => ({ stdout: "{not-json", durationMs: 1, peakRssKiB: null }),
  });
  assert.equal(invalid.runtimeState, "invalid_model_response");
  assert.equal(invalid.answers[0]?.answer, "not_visible");
});

test("hash, projector, and CPU-build checks fail closed", async () => {
  const dir = mkdtempSync(join(tmpdir(), "eros-hash-"));
  const file = join(dir, "tiny.bin");
  writeFileSync(file, "not-the-model");
  const digest = await sha256File(file);
  assert.notEqual(digest, "67d1659bfe71b89d50b45a4ad1a9e5b997e5bb16ce5da66a6a6167abd569e9e2");
  assert.equal(cpuCacheFailures("GGML_CPU:BOOL=ON\nGGML_CUDA:BOOL=ON\n").some((line) => line.includes("GGML_CUDA")), true);
  assert.equal(cpuCacheFailures("GGML_CPU:BOOL=OFF\n").some((line) => line.includes("GGML_CPU")), true);
  assert.equal(linkedGpuLibraries("libggml-cpu.so.1\nlibggml-cuda.so.1").length > 0, true);
  assert.equal(linkedGpuLibraries("libggml-cpu.so.1\nlibc.so.6").length, 0);
  const mismatch = await collectSemanticAnswers({
    checklist: [identityItem("mark_side")],
    images: [],
    inspect: async () => ({ state: "hash_mismatch", detail: "model" }),
    run: async () => { throw new Error("should not run"); },
  });
  assert.equal(mismatch.runtimeState, "hash_mismatch");
  const projector = await collectSemanticAnswers({
    checklist: [identityItem("mark_side")],
    images: [],
    inspect: async () => ({ state: "projector_mismatch", detail: "mmproj" }),
    run: async () => { throw new Error("should not run"); },
  });
  assert.equal(projector.runtimeState, "projector_mismatch");
  const cpu = await collectSemanticAnswers({
    checklist: [identityItem("mark_side")],
    images: [],
    inspect: async () => ({ state: "cpu_verification_failed", detail: "cuda" }),
    run: async () => { throw new Error("should not run"); },
  });
  assert.equal(cpu.runtimeReady, false);
});

test("a semantic pass still cannot become production eligible", async () => {
  const root = new FileAssetStore(mkdtempSync(join(tmpdir(), "eros-semantic-pass-")));
  const bytes = patternedPng();
  const saved = root.saveAsset({
    projectId: project.projectId,
    deliverableType: "character_design",
    entityCode: "MIRA",
    promptVersion: "1.2.0",
    recipeId: "character_face",
    modelId: "gemini-nano-banana-3",
    referenceAssetIds: [],
    width: 64,
    height: 80,
    mimeType: "image/png",
    bytes,
    inputsHash: "semantic-pass",
    qcStatus: "needs_person",
    revision: 1,
    promptText: canary,
  }, { assetId: "pending", verdict: "needs_person", answers: [], reviewer: "image-qc-reviewer", sawGenerationPrompt: false, createdAt: "2026-12-14T00:00:00.000Z" }, "test");
  const checklist = buildImageChecklist({ deliverableType: "character_design", project, entityCode: "MIRA", references: [] });
  const sideEvidence = "The mark is screen-right; she faces the camera, so it is her own left.";
  const answers = semanticItems(checklist).map((item) => ({
    item: item.item,
    answer: "pass" as const,
    evidence: item.item === "mark_side" || item.item === "identifying_marks_own_side" || item.item === "character_traits_and_marks"
      ? sideEvidence
      : "The visible sample matches the stated card fact.",
    confidence: 0.95,
  }));
  const assessed = assessStoredImage({
    asset: saved,
    bytes,
    project,
    aspectRatio: "3:4",
    references: [],
    generationPrompt: canary,
    semanticAnswers: answers,
    semanticRuntimeReady: true,
  });
  const asset = root.writeIndependentQc(project.projectId, saved.assetId, assessed.report, assessed.evaluation);
  const eligibility = productionEligibility({ asset, evaluation: assessed.evaluation, requireHumanApproval: false });
  assert.equal(eligibility.productionEligible, false);
  assert.equal(eligibility.semanticallySelectable, false);
  assert.equal(asset.approval.state, "pending");
});

test("the workflow reviewer hook does not receive the generation prompt and writes no approval", async () => {
  const root = new FileAssetStore(mkdtempSync(join(tmpdir(), "eros-semantic-hook-")));
  let instruction = "";
  let requestKeys: string[] = [];
  const result = await runCharacterDesign({ project, characterCode: "MIRA", candidateCount: 1, maxAttempts: 1 }, {
    store: root,
    provider: { id: "nano-banana", modelId: "gemini-nano-banana-3", mock: true, async generate() {
      return { modelId: "gemini-nano-banana-3", mimeType: "image/png", bytes: patternedPng(), referenceAssetIds: [] };
    } },
    imageSize: "1K",
    semanticReviewer: async (request) => {
      instruction = reviewerInstruction(semanticItems(request.checklist));
      requestKeys = Object.keys(request);
      return {
        runtimeReady: false,
        instruction,
        answers: semanticItems(request.checklist).map((item) => ({
          item: item.item,
          answer: "not_visible" as const,
          evidence: "The mocked reviewer did not inspect a production picture.",
          confidence: 0,
        })),
      };
    },
  });
  assert.equal(requestKeys.includes("prompt"), false);
  assert.equal(requestKeys.includes("forbiddenText"), true);
  const promptText = readFileSync(join(root.projectDir(project.projectId), "assets", result.assets[0]!.assetId, "prompt.txt"), "utf8");
  assert.equal(promptText.length > 12, true);
  assert.equal(instruction.includes(promptText), false);
  const asset = result.assets[0]!;
  assert.equal(asset.approval.state, "pending");
  assert.equal(result.selected, undefined);
  const evaluation = readQcEvaluation(root.projectDir(project.projectId), asset.assetId);
  assert.equal(evaluation?.approvalWritten, false);
  assert.equal(productionEligibility({ asset, evaluation, requireHumanApproval: false }).productionEligible, false);
});

test("a stale asset and a packet hash mismatch are rejected", async () => {
  const root = new FileAssetStore(mkdtempSync(join(tmpdir(), "eros-semantic-stale-")));
  const bytes = patternedPng();
  const saved = root.saveAsset({
    projectId: project.projectId,
    deliverableType: "character_design",
    entityCode: "MIRA",
    promptVersion: "1.2.0",
    recipeId: "character_face",
    modelId: "gemini-nano-banana-3",
    referenceAssetIds: [],
    width: 64,
    height: 80,
    mimeType: "image/png",
    bytes,
    inputsHash: "stale-hash",
    qcStatus: "needs_person",
    revision: 1,
    promptText: canary,
  }, { assetId: "pending", verdict: "needs_person", answers: [], reviewer: "image-qc-reviewer", sawGenerationPrompt: false, createdAt: "2026-12-14T00:00:00.000Z" }, "test");
  const stale = { ...saved, lineage: "stale" as const };
  assert.throws(() => assessStoredImage({
    asset: stale,
    bytes,
    project,
    aspectRatio: "3:4",
    references: [],
    generationPrompt: canary,
  }), /stale|changed/);
  const current = assessStoredImage({
    asset: saved,
    bytes,
    project,
    aspectRatio: "3:4",
    references: [],
    generationPrompt: canary,
  });
  const { validateIndependentVerdict } = await import("../../src/qc/independent.ts");
  assert.throws(() => validateIndependentVerdict({
    packet: current.packet,
    verdict: {
      level: "image_asset",
      targetId: current.packet.targetId,
      packetId: current.packet.packetId,
      reviewer: "qc-reviewer",
      verdict: current.report.verdict === "needs_person" ? "fail" : current.report.verdict,
      answers: current.report.answers
        .filter((answer): answer is typeof answer & { answer: "pass" | "fail" | "not_visible" } => answer.answer !== "not_applicable")
        .map((answer) => ({ item: answer.item, mustPass: answer.mustPass, answer: answer.answer, confidence: answer.confidence ?? 0, evidence: answer.evidence })),
    },
    current: { sha256: "different-hash", inputsHash: saved.inputsHash, lineage: "current" },
  }), /changed|packet/);
  assert.throws(() => validateIndependentVerdict({
    packet: current.packet,
    verdict: {
      level: "image_asset",
      targetId: current.packet.targetId,
      packetId: "packet-mismatch",
      reviewer: "qc-reviewer",
      verdict: current.report.verdict === "needs_person" ? "fail" : current.report.verdict,
      answers: current.report.answers
        .filter((answer): answer is typeof answer & { answer: "pass" | "fail" | "not_visible" } => answer.answer !== "not_applicable")
        .map((answer) => ({ item: answer.item, mustPass: answer.mustPass, answer: answer.answer, confidence: answer.confidence ?? 0, evidence: answer.evidence })),
    },
    current: { sha256: saved.sha256, inputsHash: saved.inputsHash, lineage: "current" },
  }), /packet/);
});

test("the application attaches the checklist id and ignores a numeric item field", () => {
  const requests = orderedRequests([identityItem("mark_side"), identityItem("costume_match")]);
  assert.deepEqual(requests.map((entry) => entry.position), [1, 2]);
  assert.deepEqual(requests.map((entry) => entry.itemId), ["mark_side", "costume_match"]);
  const parsed = parseSingleItemResponse(JSON.stringify({ item: "1", answer: "fail", evidence: "The mark is on screen-left, her own right cheek.", confidence: 0.4 }));
  const stored = attachChecklistId("mark_side", parsed);
  assert.equal(stored.item, "mark_side");
  assert.equal(stored.answer, "fail");
  assert.throws(() => parseSingleItemResponse('{"answer":"pass","evidence":"visible face","confidence":0.5}{"answer":"fail","evidence":"other face","confidence":0.5}'), /JSON|more than one/);
  assert.throws(() => parseSingleItemResponse(JSON.stringify({ items: [
    { answer: "pass", evidence: "The face is visible here.", confidence: 0.5 },
    { answer: "fail", evidence: "The other face differs.", confidence: 0.5 },
  ] })), /more than one/);
  assert.throws(() => parseSingleItemResponse("{}"), /Invalid answer|empty/);
  assert.throws(() => parseSingleItemResponse(JSON.stringify({ answer: "maybe", evidence: "The face is visible.", confidence: 0.5 })), /Invalid answer/);
  assert.throws(() => parseSingleItemResponse(JSON.stringify({ answer: "pass", evidence: "short", confidence: 0.5 })), /Missing evidence/);
  assert.throws(() => parseSingleItemResponse(JSON.stringify({ answer: "pass", evidence: "The face is visible.", confidence: "0.9" })), /Invalid confidence/);
});

test("screen side follows the viewer and a mirror swaps it", () => {
  assert.equal(viewerSide(10, 200), "screen-left");
  assert.equal(viewerSide(150, 200), "screen-right");
  assert.equal(SCREEN_SIDES.screenLeft.includes("viewer"), true);
  const mark = calibrationCases().find((entry) => entry.id === "mark-right")!;
  const drawn = renderCase(mark);
  assert.equal(describeCheekMark(drawn.reviewed), "screen-right");
  assert.equal(describeCheekMark(flipHorizontal(drawn.reviewed)), "screen-left");
  assert.equal(compareMarkSides("screen-left", "screen-right"), "fail");
  const obscured = calibrationCases().find((entry) => entry.id === "mark-obscured")!;
  assert.equal(describeCheekMark(renderCase(obscured).reviewed), "absent");
  assert.equal(obscured.expected, "not_visible");
  const tiny = calibrationCases().find((entry) => entry.id === "mark-tiny")!;
  assert.equal(describeCheekMark(renderCase(tiny).reviewed), "unclear");
  assert.equal(tiny.expected, "not_visible");
});

test("invalid mark_side model wording becomes certified not_visible", () => {
  const sanitized = sanitizeMarkSideResponse("mark_side", {
    answer: "not_visible",
    evidence: "Scar not seen in frame.",
    confidence: 0.4,
  });
  assert.equal(sanitized.answer, "not_visible");
  assert.match(sanitized.evidence, /Cannot establish screen-side/);
  assert.equal(sanitized.confidence, 0);
});

test("calibration ground truth is not copied into the model instruction", () => {
  const cases = calibrationCases();
  assert.equal(cases.length >= 40 && cases.length <= 60, true);
  for (const entry of cases) {
    const item = identityItem(entry.item);
    item.description = entry.question;
    item.expected = "Compare only what is visible in the two pictures.";
    const instruction = singleItemInstruction(item, { crops: entry.item === "mark_side" });
    assert.equal(instruction.includes(entry.explanation), false);
    assert.equal(instruction.includes(entry.id), false);
    assert.equal(instruction.includes('"item"'), false);
  }
});
