import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { loadConfig } from "../../src/config.ts";
import { assessStoredImage, productionEligibility, readQcEvaluation } from "../../src/qc/enforce.ts";
import { getQcPacketForAsset } from "../../src/qc/get-qc-packet-for-asset.ts";
import { faceScorerFor } from "../../src/qc/face-scorer.ts";
import { buildImageChecklist } from "../../src/qc/checklist-v2.ts";
import { QcVerdictRefusal, recordIndependentQcVerdict } from "../../src/qc/record-independent-verdict.ts";
import { parseSemanticReviewerMode, resolveSemanticReviewerMode, DEFER_REVIEWER_CONFIG_ID } from "../../src/qc/semantic-reviewer-config.ts";
import { collectSemanticAnswers } from "../../src/qc/semantic-reviewer.ts";
import { PENDING_SEMANTIC_REVIEW_EVIDENCE } from "../../src/qc/observation-state.ts";
import { patternedPng } from "../../src/image/png.ts";
import { qcQualifies } from "../../src/workflows/gates.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/first-light-demo/project.json", "utf8")));

test("default semantic mode resolves to defer_to_agent", () => {
  const config = loadConfig({ EROS_SEMANTIC_REVIEWER: undefined }, {});
  assert.equal(resolveSemanticReviewerMode(config), "defer_to_agent");
  assert.equal(parseSemanticReviewerMode(undefined), "defer_to_agent");
  assert.equal(parseSemanticReviewerMode("local_qwen"), "local_qwen");
});

test("claude_code_opus without authorization falls back to defer_to_agent", () => {
  const prev = process.env.EROS_SEMANTIC_REVIEWER;
  const prevAllow = process.env.EROS_ALLOW_CLAUDE_CODE_QC;
  process.env.EROS_SEMANTIC_REVIEWER = "claude_code_opus";
  process.env.EROS_ALLOW_CLAUDE_CODE_QC = "1";
  try {
    const resolved = resolveSemanticReviewerMode(loadConfig(), { live: false, confirmPaid: false });
    assert.equal(resolved, "defer_to_agent");
  } finally {
    if (prev === undefined) delete process.env.EROS_SEMANTIC_REVIEWER;
    else process.env.EROS_SEMANTIC_REVIEWER = prev;
    if (prevAllow === undefined) delete process.env.EROS_ALLOW_CLAUDE_CODE_QC;
    else process.env.EROS_ALLOW_CLAUDE_CODE_QC = prevAllow;
  }
});

test("paid_agent without authorization falls back to defer_to_agent", () => {
  const config = loadConfig({
    EROS_SEMANTIC_REVIEWER: "paid_agent",
    EROS_ALLOW_PAID_VISION_QC: "true",
    EROS_VISION_QC: "gemini",
    NANO_BANANA_API_KEY: "test-key",
  }, {});
  assert.equal(resolveSemanticReviewerMode(config, { live: false, confirmPaid: false }), "defer_to_agent");
});

test("defer mode assessStoredImage supplies images in packet and excludes prompt", () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "defer-qc-")));
  const bytes = patternedPng();
  const refBytes = patternedPng();
  const ref = store.saveAsset({
    projectId: project.projectId,
    deliverableType: "character_design",
    entityCode: "MIRA",
    promptVersion: "1",
    recipeId: "character_face",
    modelId: "test",
    referenceAssetIds: [],
    width: 64,
    height: 80,
    mimeType: "image/png",
    bytes: refBytes,
    inputsHash: "ref",
    qcStatus: "pass",
    revision: 1,
    promptText: "REFERENCE ONLY",
  }, { assetId: "ref", verdict: "pass", answers: [{ item: "image_readable", mustPass: true, answer: "pass", evidence: "Readable PNG image bytes.", source: "deterministic" }], reviewer: "image-qc-reviewer", sawGenerationPrompt: false, createdAt: "2026-01-01T00:00:00.000Z" }, "t");
  store.setApproval(project.projectId, ref.assetId, { state: "approved", by: "test", at: "2026-01-01T00:00:00.000Z", channel: "script" });
  const prompt = "UNIQUE_GENERATION_PROMPT_SENTENCE_FOR_EXCLUSION_TEST";
  const saved = store.saveAsset({
    projectId: project.projectId,
    deliverableType: "expression_set",
    entityCode: "MIRA",
    view: "neutral",
    promptVersion: "1",
    recipeId: "expression_set",
    modelId: "test",
    referenceAssetIds: [ref.assetId],
    width: 64,
    height: 80,
    mimeType: "image/png",
    bytes,
    inputsHash: "tgt",
    qcStatus: "fail",
    revision: 1,
    promptText: prompt,
  }, { assetId: "tgt", verdict: "fail", answers: [{ item: "image_readable", mustPass: true, answer: "pass", evidence: "Readable PNG image bytes.", source: "deterministic" }], reviewer: "image-qc-reviewer", sawGenerationPrompt: false, createdAt: "2026-01-01T00:00:00.000Z" }, "t");
  const asset = store.getAsset(project.projectId, saved.assetId);
  const bundle = getQcPacketForAsset({ store, project, asset, semanticReviewerMode: "defer_to_agent" });
  assert.ok(bundle.images.some((image) => image.role === "target" && image.bytes.length > 0));
  assert.ok(bundle.images.some((image) => image.role === "reference" && image.bytes.length > 0));
  assert.equal(JSON.stringify(bundle.packet).includes(prompt), false);
  assert.equal(bundle.taskType, "character_expression");
  const assessed = assessStoredImage({
    asset,
    bytes,
    project,
    aspectRatio: "3:4",
    expressionId: "neutral",
    references: [{ assetId: ref.assetId, sha256: ref.sha256, role: "reference", approved: true, lineage: "current", deliverableType: ref.deliverableType }],
    generationPrompt: prompt,
    semanticRuntimeReady: false,
    semanticReviewerMode: "defer_to_agent",
  });
  assert.equal(assessed.report.verdict, "fail");
  assert.equal(assessed.report.workflowState, "needs_person");
  assert.ok(assessed.report.answers.some((a) => a.evidence.includes(PENDING_SEMANTIC_REVIEW_EVIDENCE)));
  assert.equal(qcQualifies(store, { ...asset, qcStatus: assessed.report.verdict, workflowState: assessed.report.workflowState }), false);
});

test("recordIndependentQcVerdict rejects stale hash and accepts valid verdict", () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "defer-qc-rec-")));
  const bytes = patternedPng();
  const saved = store.saveAsset({
    projectId: project.projectId,
    deliverableType: "expression_set",
    entityCode: "MIRA",
    view: "neutral",
    promptVersion: "1",
    recipeId: "expression_set",
    modelId: "test",
    referenceAssetIds: [],
    width: 64,
    height: 80,
    mimeType: "image/png",
    bytes,
    inputsHash: "x",
    qcStatus: "fail",
    revision: 1,
    promptText: "prompt",
  }, { assetId: "x", verdict: "fail", answers: [{ item: "image_readable", mustPass: true, answer: "pass", evidence: "Readable PNG image bytes.", source: "deterministic" }], reviewer: "image-qc-reviewer", sawGenerationPrompt: false, createdAt: "2026-01-01T00:00:00.000Z" }, "t");
  const asset = store.getAsset(project.projectId, saved.assetId);
  const bundle = getQcPacketForAsset({ store, project, asset, expressionId: "neutral" });
  const checklist = buildImageChecklist({ deliverableType: asset.deliverableType, project, entityCode: asset.entityCode, expressionId: "neutral", references: [] });
  const semanticItems = checklist.filter((item) => item.checkable && item.kind !== "technical");
  const answers = semanticItems.map((item) => ({
    item: item.item,
    answer: "pass" as const,
    evidence: item.item === "mark_side" || item.item === "identifying_marks_own_side"
      ? "The mark is on screen-right, her own left cheek when she faces the camera."
      : item.item === "character_identity" || item.item === "identity_matches_reference"
        ? "Face and hair match the reference on screen-left and screen-right regions."
        : "The visible requirement is satisfied in the frame with clear evidence.",
    confidence: 0.85,
  }));
  assert.throws(() => recordIndependentQcVerdict(store, {
    project,
    assetId: asset.assetId,
    packetId: bundle.packet.packetId,
    checklistVersion: bundle.checklistVersion,
    sha256: "dead".repeat(8),
    reviewer: "qc-reviewer",
    reviewerMode: "defer_to_agent",
    reviewerConfigurationId: DEFER_REVIEWER_CONFIG_ID,
    answers,
    expressionId: "neutral",
  }), QcVerdictRefusal);
  const recorded = recordIndependentQcVerdict(store, {
    project,
    assetId: asset.assetId,
    packetId: bundle.packet.packetId,
    checklistVersion: bundle.checklistVersion,
    sha256: asset.sha256,
    reviewer: "qc-reviewer",
    reviewerMode: "defer_to_agent",
    reviewerConfigurationId: DEFER_REVIEWER_CONFIG_ID,
    answers,
    expressionId: "neutral",
  });
  const evaluation = readQcEvaluation(store.projectDir(project.projectId), asset.assetId);
  assert.equal(evaluation?.semanticAvailable, true);
  assert.equal(evaluation?.verdict, recorded.asset.qcStatus);
  assert.ok(recorded.submissionId.startsWith("qcsub_"));
});

test("recordIndependentQcVerdict can validate without overwriting qc.json", () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "defer-qc-pilot-")));
  const bytes = patternedPng();
  const saved = store.saveAsset({
    projectId: project.projectId,
    deliverableType: "expression_set",
    entityCode: "MIRA",
    view: "neutral",
    promptVersion: "1",
    recipeId: "expression_set",
    modelId: "test",
    referenceAssetIds: [],
    width: 64,
    height: 80,
    mimeType: "image/png",
    bytes,
    inputsHash: "pilot",
    qcStatus: "pass",
    revision: 1,
    promptText: "prompt",
  }, {
    assetId: "pilot",
    verdict: "pass",
    answers: [{ item: "image_readable", mustPass: true, answer: "pass", evidence: "Readable PNG image bytes.", source: "deterministic" }],
    reviewer: "qc-reviewer",
    sawGenerationPrompt: false,
    createdAt: "2026-01-01T00:00:00.000Z",
  }, "t");
  const asset = store.getAsset(project.projectId, saved.assetId);
  const qcPath = join(store.projectDir(project.projectId), "assets", asset.assetId, "qc.json");
  const before = readFileSync(qcPath, "utf8");
  const bundle = getQcPacketForAsset({ store, project, asset, expressionId: "neutral" });
  const checklist = buildImageChecklist({ deliverableType: asset.deliverableType, project, entityCode: asset.entityCode, expressionId: "neutral", references: [] });
  const semanticItems = checklist.filter((item) => item.checkable && item.kind !== "technical");
  const answers = semanticItems.map((item) => ({
    item: item.item,
    answer: "pass" as const,
    evidence: item.item === "mark_side"
      ? "Mark on screen-right cheek; subject faces camera, so own-left cheek matches the bible."
      : "Visible requirement satisfied with clear evidence in the frame.",
    confidence: 0.9,
  }));
  recordIndependentQcVerdict(store, {
    project,
    assetId: asset.assetId,
    packetId: bundle.packet.packetId,
    checklistVersion: bundle.checklistVersion,
    sha256: asset.sha256,
    reviewer: "qc-reviewer",
    reviewerMode: "defer_to_agent",
    reviewerConfigurationId: DEFER_REVIEWER_CONFIG_ID,
    answers,
    expressionId: "neutral",
  }, { persistAssetQc: false });
  assert.equal(readFileSync(qcPath, "utf8"), before);
});

test("FaceScorer remains unconfigured in production path", async () => {
  const scorer = faceScorerFor({ mockAllowed: false });
  assert.equal(scorer.configured, false);
  const result = await scorer.score({
    targetSha256: "a".repeat(64),
    targetAssetId: "ast_x",
    referenceAssetIds: ["ref"],
    referenceSha256s: ["b".repeat(64)],
    entityCodes: ["MIRA"],
    deliverableType: "expression_set",
  });
  assert.equal(result.score, null);
});

test("optional Qwen path is not invoked when defer is default in assess", async () => {
  let called = false;
  const inspect = async () => {
    called = true;
    return { state: "available" as const, detail: "" };
  };
  const checklist = buildImageChecklist({ deliverableType: "expression_set", project, entityCode: "MIRA", expressionId: "neutral", references: [] });
  await collectSemanticAnswers({
    checklist,
    images: [patternedPng()],
    inspect,
    run: async () => {
      called = true;
      return { stdout: '{"answer":"pass","evidence":"visible face matches","confidence":0.9}', durationMs: 1, peakRssKiB: 0 };
    },
  });
  assert.equal(called, true);
  called = false;
  assessStoredImage({
    asset: {
      assetId: "a",
      projectId: project.projectId,
      deliverableType: "expression_set",
      entityCode: "MIRA",
      view: "neutral",
      width: 64,
      height: 80,
      mimeType: "image/png",
      sha256: "c".repeat(64),
      inputsHash: "i",
      lineage: "current",
      revision: 1,
      recipeId: "expression_set",
      modelId: "t",
      promptVersion: "1",
      createdAt: "2026-01-01T00:00:00.000Z",
      reused: false,
      referenceAssetIds: [],
      filePath: "",
      byteLength: 100,
      qcStatus: "fail",
      approval: { state: "pending" },
    },
    bytes: patternedPng(),
    project,
    aspectRatio: "3:4",
    expressionId: "neutral",
    references: [],
    generationPrompt: "short",
    semanticRuntimeReady: false,
    semanticReviewerMode: "defer_to_agent",
  });
  assert.equal(called, false);
});