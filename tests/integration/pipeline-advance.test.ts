import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { patternedPng } from "../../src/image/png.ts";
import { semanticItems } from "../../src/qc/semantic-reviewer.ts";
import { productionEligibility, readQcEvaluation } from "../../src/qc/enforce.ts";
import { recordReviewDecision } from "../../src/review/decisions.ts";
import type { ImageRequest, ImageResponse } from "../../src/schemas.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { advancePipeline, selectDesignAndAdvance } from "../../src/workflows/advance.ts";
import { runCharacterDesign, runExpressions, runReferenceSheet } from "../../src/workflows/run.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/first-light-demo/project.json", "utf8")));

function tools(failAfter = Number.POSITIVE_INFINITY) {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "eros-advance-")));
  let calls = 0;
  const provider = {
    id: "nano-banana" as const,
    modelId: "gemini-nano-banana-3",
    mock: true,
    async generate(request: ImageRequest): Promise<ImageResponse> {
      calls += 1;
      if (calls > failAfter) throw new Error("stopped");
      return { modelId: "gemini-nano-banana-3", mimeType: "image/png", bytes: patternedPng(), referenceAssetIds: request.references.map((item) => item.assetId) };
    },
  };
  return { store, provider, imageSize: "1K" as const, calls: () => calls };
}

test("selecting a design generates reference views from that design only", async () => {
  const box = tools();
  const design = await runCharacterDesign({ project, characterCode: "MIRA", candidateCount: 2, maxAttempts: 1 }, box);
  assert.equal(design.selected, undefined);
  const before = box.calls();
  const waiting = await advancePipeline(box, project, "MIRA");
  assert.equal(waiting.stage, "waiting_for_design_selection");
  assert.equal(box.calls(), before);
  const chosen = design.assets[0]!;
  const other = design.assets[1]!;
  const selected = await selectDesignAndAdvance(box, project, chosen.assetId, "harsha");
  assert.equal(selected.approvalState, "approved");
  assert.equal(selected.advance.stage, "waiting_for_design_selection");
  assert.equal(box.calls(), before);
  assert.equal(box.store.getAsset(project.projectId, chosen.assetId).approval.channel, "script");
  assert.equal(box.store.listAssets(project.projectId).some((asset) => asset.deliverableType === "character_reference_sheet"), false);
  assert.equal(box.store.listAssets(project.projectId).some((asset) => asset.assetId === other.assetId && asset.approval.state === "pending"), true);
});

test("reference approval starts expressions and needs_person pauses costume", async () => {
  const box = tools();
  const design = await runCharacterDesign({ project, characterCode: "MIRA", candidateCount: 1, maxAttempts: 1 }, box);
  await selectDesignAndAdvance(box, project, design.assets[0]!.assetId, "harsha");
  const early = await advancePipeline(box, project, "MIRA");
  assert.equal(early.stage, "waiting_for_design_selection");
  assert.equal(box.store.listAssets(project.projectId).some((asset) => asset.deliverableType === "expression_set" || asset.deliverableType === "character_reference_sheet"), false);
  const callsBefore = box.calls();
  const expressions = await advancePipeline(box, project, "MIRA");
  assert.equal(expressions.stage, "waiting_for_design_selection");
  assert.equal(box.calls(), callsBefore);
  assert.equal(box.store.listAssets(project.projectId).some((asset) => asset.deliverableType === "costume_reference"), false);
});

test("a lost response does not request the reference views again", async () => {
  const box = tools();
  const design = await runCharacterDesign({ project, characterCode: "MIRA", candidateCount: 1, maxAttempts: 1 }, box);
  recordReviewDecision(box.store, { projectId: project.projectId, assetId: design.assets[0]!.assetId, decision: "approve", reviewer: "harsha" });
  const calls = box.calls();
  const lost = await advancePipeline(box, project, "MIRA", { responseLost: true });
  assert.equal(lost.providerCallsSkipped, true);
  assert.equal(box.calls(), calls);
  assert.equal(box.store.listAssets(project.projectId).some((asset) => asset.deliverableType === "character_reference_sheet"), false);
});

test("expression generation resumes without repeating a saved expression", async () => {
  const box = tools();
  let limit: number | undefined = 1;
  let expressionCalls = 0;
  box.provider.generate = async (request: ImageRequest) => {
    expressionCalls += 1;
    if (limit !== undefined && expressionCalls > limit) throw new Error("stopped");
    return { modelId: "gemini-nano-banana-3", mimeType: "image/png", bytes: patternedPng(), referenceAssetIds: request.references.map((item) => item.assetId) };
  };
  const design = await runCharacterDesign({ project, characterCode: "MIRA", candidateCount: 1, maxAttempts: 1 }, box);
  recordReviewDecision(box.store, { projectId: project.projectId, assetId: design.assets[0]!.assetId, decision: "approve", reviewer: "harsha" });
  limit = undefined;
  expressionCalls = 0;
  const sheet = await runReferenceSheet({ project, characterCode: "MIRA", identityAssetId: design.assets[0]!.assetId }, box);
  assert.equal(sheet.status, "blocked");
  const expressions = await runExpressions({ project, characterCode: "MIRA" }, box);
  assert.equal(expressions.status, "blocked");
  assert.equal(expressions.assets.length, 0);
  assert.equal(expressionCalls, 0);
});

test("expression QC pass starts costume and still does not approve", async () => {
  const box = tools();
  const passing = {
    ...box,
    semanticReviewer: async (request: { checklist: Parameters<typeof semanticItems>[0]; images: Buffer[] }) => ({
      runtimeReady: true,
      instruction: "Compare the pictures only.",
      answers: semanticItems(request.checklist).map((item) => ({
        item: item.item,
        answer: "pass" as const,
        evidence: item.item === "mark_side" || item.item === "screen_side"
          ? "The mark is screen-right; she faces the camera, so it is her own left."
          : "The painted sample shows the required visible fact.",
        confidence: 0.95,
      })),
    }),
  };
  const design = await runCharacterDesign({ project, characterCode: "MIRA", candidateCount: 1, maxAttempts: 1 }, passing);
  const selected = await selectDesignAndAdvance(passing, project, design.assets[0]!.assetId, "harsha");
  assert.equal(selected.advance.stage, "waiting_for_design_selection");
  const calls = box.calls();
  const waiting = await advancePipeline(passing, project, "MIRA", { continuePastExpressions: true });
  assert.equal(waiting.stage, "waiting_for_design_selection");
  assert.equal(box.calls(), calls);
  assert.equal(box.store.listAssets(project.projectId).some((asset) => asset.deliverableType === "costume_reference" || asset.deliverableType === "expression_set"), false);
});
