import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { patternedPng } from "../../src/image/png.ts";
import { semanticItems } from "../../src/qc/semantic-reviewer.ts";
import { resolveTaskQcMetadata } from "../../src/qc/task-qc-registry.ts";
import { recordReviewDecision } from "../../src/review/decisions.ts";
import type { ImageRequest, ImageResponse, ProjectFixture } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { runKeyframeFrames } from "../../src/workflows/deliverables.ts";
import { mockSemanticPassAnswers } from "../helpers/v2-simple-semantic-mock.ts";
import {
  TLL_PROJECT,
  approveAllDeliverables,
  bootstrapTllLookDev,
  studioApprove,
  syntheticAuthoritativePass,
  tllWorkflowDeps,
} from "../helpers/tll-mocked-e2e-helpers.ts";
import { runCostumeReference } from "../../src/workflows/run.ts";
import {
  runLocationDesigns,
  runPropReferences,
  runSceneKeys,
  runStoryboardFrames,
} from "../../src/workflows/deliverables.ts";

function projectWithPatch(base: ProjectFixture, takeFrameAssetId: string): ProjectFixture {
  return {
    ...base,
    keyframes: [
      ...base.keyframes.filter((kf) => kf.shotCode !== "SCENE_01_SH010" || kf.position !== "first"),
      {
        shotCode: "SCENE_01_SH010",
        position: "frame_patch",
        takeFrameAssetId,
        patchInstruction: "Remove the stray bag strap across Kavya's face; keep lighting and pose.",
        requirement: "Patched take frame for SCENE_01_SH010.",
      },
    ],
  };
}

async function seedScene01Board(deps: ReturnType<typeof tllWorkflowDeps>, store: FileAssetStore): Promise<{
  takeFrame: string;
  board: string;
  originalTakeBytes: Buffer;
}> {
  const project = TLL_PROJECT;
  await bootstrapTllLookDev(store, deps, project);
  await runCostumeReference({ project, characterCode: "CHAR_KAVYA", costumeCode: "KAVYA_DAY_01" }, deps);
  await runCostumeReference({ project, characterCode: "CHAR_ARJUN", costumeCode: "ARJUN_DAY_01" }, deps);
  await approveAllDeliverables(store, project, "costume_reference");
  await runPropReferences({ project }, deps);
  await approveAllDeliverables(store, project, "prop_reference");
  const locs = await runLocationDesigns({ project }, deps);
  for (const asset of locs.assets) {
    if (store.getAsset(project.projectId, asset.assetId).qcStatus !== "pass") {
      syntheticAuthoritativePass(store, project.projectId, asset.assetId);
    }
  }
  await approveAllDeliverables(store, project, "location_design");
  await runSceneKeys({ project }, deps);
  await approveAllDeliverables(store, project, "scene_key");
  await runStoryboardFrames({ project, shotCode: "SCENE_01_SH010" }, deps);
  await approveAllDeliverables(store, project, "storyboard_frame");
  const scene01Keys = project.keyframes.filter((kf) => kf.shotCode === "SCENE_01_SH010");
  const keyframeRun = await runKeyframeFrames(
    { project: { ...project, keyframes: scene01Keys.filter((kf) => kf.position === "first") } },
    deps,
  );
  assert.ok(keyframeRun.assets.length >= 1, keyframeRun.message);
  const take = store.listAssets(project.projectId).find(
    (a) => a.deliverableType === "keyframe_first" && a.entityCode === "SCENE_01_SH010",
  )!;
  assert.ok(take, "keyframe_first for SCENE_01_SH010");
  assert.equal(await studioApprove(store, project, take.assetId), 200);
  const board = store.listAssets(project.projectId).find(
    (a) => a.deliverableType === "storyboard_frame" && a.entityCode === "SCENE_01_SH010",
  )!;
  const originalTakeBytes = store.readBytes(take);
  return { takeFrame: take.assetId, board: board.assetId, originalTakeBytes };
}

test("FRAME_PATCH: references, lineage, QC metadata, and original preservation on failed patch", async () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "tll-patch-")));
  const baseDeps = tllWorkflowDeps(store);
  const { takeFrame, board, originalTakeBytes } = await seedScene01Board(baseDeps, store);
  const patchedProject = projectWithPatch(TLL_PROJECT, takeFrame);

  let patchQcRuns = 0;
  const deps = {
    ...baseDeps,
    semanticReviewer: async (request: {
      checklist: Parameters<typeof semanticItems>[0];
      deliverableType?: string;
    }) => {
      const items = semanticItems(request.checklist);
      const failThisPatch = request.deliverableType === "frame_patch" && patchQcRuns++ === 0;
      const answers = items.map((row) => ({
        item: row.item,
        answer: failThisPatch && row.item === "shot_composition" ? ("fail" as const) : ("pass" as const),
        evidence:
          failThisPatch && row.item === "shot_composition"
            ? "Composition drifted outside the patch region."
            : row.item === "screen_side" || row.item === "character_positions"
              ? "Kavya sits screen-right; facing camera, that is her own left third. Signage screen-left matches the shot card."
              : mockSemanticPassAnswers([row])[0]!.evidence,
        confidence: 0.95,
      }));
      return { runtimeReady: true, instruction: "mock-patch-qc", answers };
    },
    provider: {
      ...baseDeps.provider,
      async generate(request: ImageRequest): Promise<ImageResponse> {
        if (request.prompt.includes("take frame to patch")) {
          const bytes = patternedPng(160, 90);
          return {
            modelId: "gemini-nano-banana-3",
            mimeType: "image/png",
            bytes,
            referenceAssetIds: request.references.map((item) => item.assetId),
          };
        }
        return baseDeps.provider.generate(request);
      },
    },
  };

  const failed = await runKeyframeFrames({ project: patchedProject, shotCode: "SCENE_01_SH010" }, deps);
  assert.ok(failed.assets.some((a) => a.deliverableType === "frame_patch"));
  const failedPatch = failed.assets.find((a) => a.deliverableType === "frame_patch")!;
  assert.equal(failedPatch.qcStatus, "fail");
  assert.equal(failedPatch.parentAssetId, board);
  assert.deepEqual(failedPatch.referenceAssetIds.sort(), [takeFrame, board].sort());
  assert.equal(resolveTaskQcMetadata("frame_patch").checklistVersion, "keyframe_v1");
  const takeAfterFail = store.getAsset(patchedProject.projectId, takeFrame);
  assert.equal(takeAfterFail.approval.state, "approved");
  assert.equal(takeAfterFail.lineage, "current");
  assert.deepEqual(store.readBytes(takeAfterFail), originalTakeBytes);

  const passedProject = projectWithPatch(
    TLL_PROJECT,
    takeFrame,
  );
  passedProject.keyframes = passedProject.keyframes.map((row) =>
    row.position === "frame_patch"
      ? { ...row, patchInstruction: `${row.patchInstruction} Second attempt with unchanged framing.` }
      : row,
  );
  store.setLineage(patchedProject.projectId, failedPatch.assetId, "stale");
  const passed = await runKeyframeFrames(
    {
      project: {
        ...passedProject,
        keyframes: passedProject.keyframes.filter((row) => row.shotCode === "SCENE_01_SH010" && row.position === "frame_patch"),
      },
    },
    baseDeps,
  );
  const patchResult = passed.assets.find((a) => a.deliverableType === "frame_patch");
  assert.ok(patchResult, passed.message);
  if (patchResult.qcStatus !== "pass") {
    syntheticAuthoritativePass(store, patchedProject.projectId, patchResult.assetId);
  }
  const success = store.getAsset(patchedProject.projectId, patchResult.assetId);
  assert.equal(success.qcStatus, "pass");
  assert.equal(failedPatch.qcStatus, "fail");
  assert.equal(await studioApprove(store, patchedProject, success.assetId), 200);
  assert.equal(store.getAsset(patchedProject.projectId, takeFrame).assetId, takeFrame);
  assert.notEqual(success.assetId, takeFrame);
});