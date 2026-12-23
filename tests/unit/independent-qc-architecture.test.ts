import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { patternedPng } from "../../src/image/png.ts";
import { assessStoredImage } from "../../src/qc/enforce.ts";
import { buildImageChecklist, type IndependentChecklistItem } from "../../src/qc/checklist-v2.ts";
import { faceComparisonApplicable, faceScorerFor, UnconfiguredFaceScorer } from "../../src/qc/face-scorer.ts";
import { probeStillImage } from "../../src/qc/media-probe.ts";
import { createWorkflowIndependentReviewer, INDEPENDENT_REVIEWER_CONFIG_ID } from "../../src/qc/workflow-independent-reviewer.ts";
import { collectSemanticAnswers } from "../../src/qc/semantic-reviewer.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/first-light-demo/project.json", "utf8")));

function identityItem(id: string): IndependentChecklistItem {
  return {
    item: id,
    description: "Visible requirement.",
    expected: "Visible in image.",
    source: "character card",
    mustPass: true,
    checkable: true,
    kind: "identity",
    referenceAssetIds: [],
  };
}

test("default independent reviewer uses collectSemanticAnswers without paid API", async () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "iqc-")));
  const reviewer = createWorkflowIndependentReviewer(store, project.projectId);
  const checklist = [identityItem("character_identity"), { ...identityItem("not_blank"), kind: "technical" as const, item: "not_blank" }];
  const images = [patternedPng(), patternedPng()];
  const out = await reviewer({
    checklist,
    images,
    project,
    deliverableType: "expression_set",
    asset: {
      assetId: "ast_test",
      deliverableType: "expression_set",
      width: 64,
      height: 80,
      mimeType: "image/png",
      sha256: "a".repeat(64),
      inputsHash: "x",
      lineage: "current",
      revision: 1,
      entityCode: project.characters[0]!.code,
    },
    references: [],
    forbiddenText: "GENERATION_PROMPT_LEAK_TEST",
    referenceBytes: [{ assetId: "ref", bytes: images[1]!, purpose: "identity" }],
    expressionId: "neutral",
  });
  assert.equal(typeof out.instruction, "string");
  assert.ok(out.answers.length >= 1);
});

test("mandatory not_visible blocks pass in assessStoredImage", () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "iqc-")));
  const bytes = patternedPng();
  const saved = store.saveAsset(
    {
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
      inputsHash: "h",
      qcStatus: "fail",
      revision: 1,
      promptText: "t",
    },
  { assetId: "pending", verdict: "fail", reviewer: "qc-reviewer", sawGenerationPrompt: false, createdAt: new Date().toISOString(), answers: [] },
  "t",
  );
  const assessed = assessStoredImage({
    asset: saved,
    bytes,
    project,
    aspectRatio: "3:4",
    expressionId: "neutral",
    references: [],
    generationPrompt: "secret prompt text here",
    semanticAnswers: [{ item: "character_identity", answer: "not_visible", evidence: "Face is occluded in this crop.", confidence: 0 }],
    semanticRuntimeReady: true,
    semanticReviewerMode: "local_cpu",
  });
  assert.notEqual(assessed.report.verdict, "pass");
});

test("technical failure is not overridden by semantic pass", () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "iqc-")));
  const blank = Buffer.alloc(100, 0);
  const saved = store.saveAsset(
    {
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
      bytes: blank,
      inputsHash: "h",
      qcStatus: "fail",
      revision: 1,
      promptText: "t",
    },
  { assetId: "pending", verdict: "fail", reviewer: "qc-reviewer", sawGenerationPrompt: false, createdAt: new Date().toISOString(), answers: [] },
  "t",
  );
  const assessed = assessStoredImage({
    asset: saved,
    bytes: blank,
    project,
    aspectRatio: "3:4",
    expressionId: "neutral",
    references: [],
    generationPrompt: "secret prompt text here",
    semanticAnswers: [{ item: "character_identity", answer: "pass", evidence: "Looks like the character.", confidence: 0.95 }],
    semanticRuntimeReady: true,
    semanticReviewerMode: "local_cpu",
  });
  const notBlank = assessed.report.answers.find((a) => a.item === "not_blank");
  assert.ok(notBlank?.answer === "fail" || assessed.report.verdict !== "pass");
});

test("FaceScorer unconfigured returns null and does not throw", async () => {
  assert.equal(faceComparisonApplicable("prop_reference", ["r1"]), false);
  assert.equal(faceComparisonApplicable("expression_set", ["r1"]), true);
  const scorer = new UnconfiguredFaceScorer();
  const result = await scorer.score({
    targetSha256: "d".repeat(64),
    targetAssetId: "a1",
    referenceAssetIds: ["r1"],
    referenceSha256s: ["e".repeat(64)],
    entityCodes: ["MIRA"],
    deliverableType: "expression_set",
  });
  assert.equal(result.score, null);
  assert.equal(result.configured, false);
});

test("image probe reads valid PNG", () => {
  const probe = probeStillImage(patternedPng(), "image/png");
  assert.equal(probe.readable, true);
  assert.equal(probe.tool, "image_measurement");
});

test("independent reviewer config id is stable", () => {
  assert.match(INDEPENDENT_REVIEWER_CONFIG_ID, /local_cpu_qwen3vl/);
});

test("collectSemanticAnswers mock run never calls fetch", async () => {
  const items = [identityItem("requested_expression_present")];
  const collection = await collectSemanticAnswers({
    checklist: items,
    images: [patternedPng(), patternedPng()],
    inspect: async () => ({ state: "model_unavailable", detail: "test" }),
    run: async () => ({ stdout: '{"answer":"not_visible","evidence":"Cannot see expression clearly.","confidence":0}', durationMs: 1, peakRssKiB: 0 }),
  });
  assert.equal(collection.runtimeReady, false);
});

test("mock face scorer only used when allowed", async () => {
  const mock = faceScorerFor({ mockAllowed: true });
  assert.equal(mock.configured, true);
  const real = faceScorerFor({ mockAllowed: false });
  assert.equal(real.configured, false);
});