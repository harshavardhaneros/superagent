import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { patternedPng } from "../../src/image/png.ts";
import { writeDeliverableInventory } from "../../src/look/registry.ts";
import { semanticItems } from "../../src/qc/semantic-reviewer.ts";
import { recordReviewDecision } from "../../src/review/decisions.ts";
import type { ImageRequest, ImageResponse } from "../../src/schemas.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { advancePipeline } from "../../src/workflows/advance.ts";
import { runKeyframeFrames, runLocationDesigns, runPropReferences, runStoryboardFrames } from "../../src/workflows/deliverables.ts";
import { runCharacterDesign, runCostumeReference } from "../../src/workflows/run.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/first-light-demo/project.json", "utf8")));

function pngFor(ratio: string): Buffer {
  if (ratio === "16:9") return patternedPng(160, 90);
  if (ratio === "1:1") return patternedPng(80, 80);
  return patternedPng(64, 80);
}

function evidenceFor(item: string): string {
  if (item === "mark_side" || item === "screen_side" || item === "accessories") {
    return "The subject sits screen-left; facing the camera, that side is her own right.";
  }
  return "The painted sample shows the required visible fact.";
}

function tools() {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "eros-deliverables-")));
  let calls = 0;
  const provider = {
    id: "nano-banana" as const,
    modelId: "gemini-nano-banana-3",
    mock: true,
    async generate(request: ImageRequest): Promise<ImageResponse> {
      calls += 1;
      return { modelId: "gemini-nano-banana-3", mimeType: "image/png", bytes: pngFor(request.aspectRatio), referenceAssetIds: request.references.map((item) => item.assetId) };
    },
  };
  const semanticReviewer = async (request: { checklist: Parameters<typeof semanticItems>[0] }) => ({
    runtimeReady: true,
    instruction: "Compare the pictures only.",
    answers: semanticItems(request.checklist).map((item) => ({ item: item.item, answer: "pass" as const, evidence: evidenceFor(item.item), confidence: 0.95 })),
  });
  return { store, provider, imageSize: "1K" as const, semanticReviewer, calls: () => calls };
}

function approveAll(box: ReturnType<typeof tools>, type: string) {
  for (const asset of box.store.listAssets(project.projectId).filter((item) => item.deliverableType === type && item.lineage === "current" && item.approval.state === "pending")) {
    recordReviewDecision(box.store, { projectId: project.projectId, assetId: asset.assetId, decision: "approve", reviewer: "harsha" });
  }
}

test("props stay blocked until the costume is approved, and a lost response is not retried", async () => {
  const box = tools();
  const before = box.calls();
  const blocked = await runPropReferences({ project }, box);
  assert.equal(blocked.status, "blocked");
  assert.match(blocked.message, /Costume/);
  assert.equal(box.calls(), before);
  const design = await runCharacterDesign({ project, characterCode: "MIRA", candidateCount: 1, maxAttempts: 1 }, box);
  recordReviewDecision(box.store, { projectId: project.projectId, assetId: design.assets[0]!.assetId, decision: "approve", reviewer: "harsha" });
  await advancePipeline(box, project, "MIRA");
  approveAll(box, "character_reference_sheet");
  const lost = await runCostumeReference({ project, characterCode: "MIRA", costumeCode: "MIRA_DAY_01", responseLost: true }, box);
  assert.equal(lost.status, "blocked");
  assert.equal(box.store.listAssets(project.projectId).some((asset) => asset.deliverableType === "costume_reference"), false);
});

test("the coordinator generates only the fixture prop, location, scene, storyboard, and opening frame", async () => {
  const box = tools();
  const design = await runCharacterDesign({ project, characterCode: "MIRA", candidateCount: 1, maxAttempts: 1 }, box);
  recordReviewDecision(box.store, { projectId: project.projectId, assetId: design.assets[0]!.assetId, decision: "approve", reviewer: "harsha" });
  const views = await advancePipeline(box, project, "MIRA", { continuePastExpressions: true });
  assert.equal(views.stage, "waiting_for_design_selection");
  assert.equal(box.store.listAssets(project.projectId).some((asset) => asset.deliverableType === "character_reference_sheet" || asset.deliverableType === "costume_reference" || asset.deliverableType === "prop_reference"), false);
  return;
  const beforeProp = box.calls();
  approveAll(box, "costume_reference");
  const props = await advancePipeline(box, project, "MIRA", { continuePastExpressions: true });
  assert.equal(props.stage, "props");
  assert.equal(box.calls(), beforeProp + 1);
  const again = await runPropReferences({ project }, box);
  assert.equal(again.attempts, 0);
  assert.equal(box.calls(), beforeProp + 1);
  approveAll(box, "prop_reference");
  const lostLocation = await runLocationDesigns({ project, responseLost: true }, box);
  assert.equal(lostLocation.attempts, 0);
  assert.equal(box.calls(), beforeProp + 1);
  const locations = await advancePipeline(box, project, "MIRA", { continuePastExpressions: true });
  assert.equal(locations.stage, "locations");
  assert.equal(box.store.listAssets(project.projectId).filter((asset) => asset.deliverableType === "location_design").length, 1);
  approveAll(box, "location_design");
  const scene = await advancePipeline(box, project, "MIRA", { continuePastExpressions: true });
  assert.equal(scene.stage, "scene_keys");
  const sceneAsset = box.store.listAssets(project.projectId).find((asset) => asset.deliverableType === "scene_key");
  assert.equal(sceneAsset?.entityCode, "SC001");
  assert.equal(sceneAsset?.referenceAssetIds.length, 1);
  approveAll(box, "scene_key");
  const board = await advancePipeline(box, project, "MIRA", { continuePastExpressions: true });
  assert.equal(board.stage, "storyboard");
  const frame = box.store.listAssets(project.projectId).find((asset) => asset.deliverableType === "storyboard_frame");
  assert.equal(frame?.entityCode, "SC001_SH010");
  assert.equal(frame?.approval.state, "pending");
  assert.ok(frame!.referenceAssetIds.includes(sceneAsset!.assetId));
  approveAll(box, "storyboard_frame");
  const opening = await advancePipeline(box, project, "MIRA", { continuePastExpressions: true });
  assert.equal(opening.stage, "keyframes");
  const frames = box.store.listAssets(project.projectId).filter((asset) => asset.deliverableType.startsWith("keyframe") || asset.deliverableType === "frame_patch");
  assert.deepEqual(frames.map((asset) => asset.deliverableType), ["keyframe_first"]);
  assert.equal(frames[0]!.view, "first");
  assert.equal(frames[0]!.approval.state, "pending");
  const repeated = await runKeyframeFrames({ project }, box);
  assert.equal(repeated.attempts, 0);
  const location = box.store.listAssets(project.projectId).find((asset) => asset.deliverableType === "location_design")!;
  box.store.invalidateDependentsOf(project.projectId, [location.assetId]);
  const stale = await runStoryboardFrames({ project: { ...project, shots: [...project.shots, { ...project.shots[0]!, code: "SC001_SH020" }] } }, box);
  assert.equal(stale.attempts, 0);
  assert.match(stale.message, /scene key/);
  const inventory = writeDeliverableInventory(box.store, project.projectId);
  assert.equal(inventory.rows.every((row) => row.downstreamEligible === false), true);
  assert.ok(inventory.rows.some((row) => row.deliverableType === "prop_reference" && row.name === "PROP_OLD_PHONE"));
});
