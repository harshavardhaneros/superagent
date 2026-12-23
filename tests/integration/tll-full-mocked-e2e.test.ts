import assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { resolveTaskQcMetadata } from "../../src/qc/task-qc-registry.ts";
import { reviewPacket } from "../../src/review/decisions.ts";
import { writeDeliverableInventory } from "../../src/look/registry.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { advancePipeline, expressionGate } from "../../src/workflows/advance.ts";
import {
  costumeReady,
  runKeyframeFrames,
  propsReady,
  runLocationDesigns,
  runPropReferences,
  runSceneKeys,
  runStoryboardFrames,
} from "../../src/workflows/deliverables.ts";
import { readEffectiveQcReport } from "../../src/qc/authoritative-qc.ts";
import {
  characterReferenceGateComplete,
  readG1,
  selectedDesign,
} from "../../src/workflows/gates.ts";
import { recordLookDevG1IfReady } from "../../src/workflows/lookdev-package.ts";
import { prepareElementSources } from "../../src/workflows/run.ts";
import { runCostumeReference } from "../../src/workflows/run.ts";
import {
  TLL_PROJECT as project,
  approveAllDeliverables,
  bootstrapTllLookDev,
  studioApprove,
  syntheticAuthoritativePass,
  tllWorkflowDeps,
} from "../helpers/tll-mocked-e2e-helpers.ts";
import { readLookDevPackageSummary } from "../../src/workflows/lookdev-package.ts";

/** g1_only: a QC-passed stage completes without per-image Studio approval (only G1 needs a person). */
const passedStage = project.lookDevApprovalGate === "g1_only" ? "completed" : "blocked";

function assertQcRegistered(store: FileAssetStore, assetId: string, deliverableType: string): void {
  const asset = store.getAsset(project.projectId, assetId);
  const qcPath = join(store.projectDir(project.projectId), "assets", assetId, "qc.json");
  assert.equal(existsSync(qcPath), true);
  const meta = resolveTaskQcMetadata(deliverableType);
  const stored = resolveTaskQcMetadata(asset.deliverableType);
  assert.equal(stored.checklistVersion, meta.checklistVersion);
  const effective = readEffectiveQcReport(store.projectDir(project.projectId), assetId)?.report;
  assert.ok(effective?.verdict, `${deliverableType} ${asset.entityCode} missing QC verdict`);
}

test("TLL mocked end-to-end: look-dev through production stills and studio handoff packet", async () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "tll-e2e-")));
  const deps = tllWorkflowDeps(store);

  await bootstrapTllLookDev(store, deps, project);
  for (const asset of store.listAssets(project.projectId).filter((a) => a.deliverableType === "character_design")) {
    assertQcRegistered(store, asset.assetId, "character_design");
  }
  assert.ok(selectedDesign(store, project.projectId, "CHAR_KAVYA", project));
  assert.ok(selectedDesign(store, project.projectId, "CHAR_ARJUN", project));
  assert.equal(characterReferenceGateComplete(store, project, "CHAR_KAVYA"), true);
  assert.equal(characterReferenceGateComplete(store, project, "CHAR_ARJUN"), true);
  assert.deepEqual(expressionGate(deps, project, "CHAR_KAVYA"), []);
  assert.deepEqual(expressionGate(deps, project, "CHAR_ARJUN"), []);
  const lookDevOnly = readLookDevPackageSummary(store, project);
  assert.equal(lookDevOnly.complete, false);
  assert.equal(readG1(store, project.projectId), undefined);

  const kavyaCostume = await runCostumeReference(
    { project, characterCode: "CHAR_KAVYA", costumeCode: "KAVYA_DAY_01" },
    deps,
  );
  const arjunCostume = await runCostumeReference(
    { project, characterCode: "CHAR_ARJUN", costumeCode: "ARJUN_DAY_01" },
    deps,
  );
  assert.equal(kavyaCostume.status, "completed");
  assert.equal(arjunCostume.status, "completed");
  for (const asset of [...kavyaCostume.assets, ...arjunCostume.assets]) {
    assertQcRegistered(store, asset.assetId, "costume_reference");
    assert.ok(asset.referenceAssetIds.length >= 4);
    assert.equal(await studioApprove(store, project, asset.assetId), 200);
  }
  assert.equal(costumeReady(deps, project, "CHAR_KAVYA"), undefined);

  const props = await runPropReferences({ project }, deps);
  assert.ok(props.assets.length >= project.props.length);
  assert.equal(props.status, passedStage, props.message);
  await approveAllDeliverables(store, project, "prop_reference");
  assert.equal(propsReady(deps, project), undefined);

  const locations = await runLocationDesigns({ project }, deps);
  assert.ok(locations.assets.length >= project.locations.length, locations.message);
  assert.equal(locations.status, passedStage, locations.message);
  for (const asset of locations.assets) {
    if (store.getAsset(project.projectId, asset.assetId).qcStatus !== "pass") {
      syntheticAuthoritativePass(store, project.projectId, asset.assetId);
    }
  }
  await approveAllDeliverables(store, project, "location_design");

  const scenes = await runSceneKeys({ project }, deps);
  assert.ok(scenes.assets.length >= project.scenes.length);
  assert.equal(scenes.status, passedStage, scenes.message);
  await approveAllDeliverables(store, project, "scene_key");

  const boards = await runStoryboardFrames({ project }, deps);
  assert.ok(boards.assets.length >= project.shots.filter((s) => s.needsImage).length);
  assert.equal(boards.status, passedStage, boards.message);
  await approveAllDeliverables(store, project, "storyboard_frame");

  const keyframes = await runKeyframeFrames({ project }, deps);
  assert.ok(keyframes.assets.length >= 1);
  assert.ok(keyframes.status === "blocked" || keyframes.status === "completed");
  await approveAllDeliverables(store, project, "keyframe_first");
  await approveAllDeliverables(store, project, "keyframe_middle");
  await approveAllDeliverables(store, project, "keyframe_last");

  const types = [
    "prop_reference",
    "location_design",
    "scene_key",
    "storyboard_frame",
    "keyframe_first",
    "keyframe_middle",
    "keyframe_last",
  ] as const;
  for (const type of types) {
    const rows = store.listAssets(project.projectId).filter((a) => a.deliverableType === type && a.lineage === "current");
    assert.ok(rows.length > 0, `expected ${type} assets`);
    for (const row of rows) {
      assertQcRegistered(store, row.assetId, type);
      if (row.parentAssetId) {
        const parent = store.getAsset(project.projectId, row.parentAssetId);
        assert.equal(parent.lineage, "current");
      }
      assert.equal(row.approval.state, "approved");
    }
  }

  const needsImageShots = project.shots.filter((s) => s.needsImage);
  assert.equal(
    store.listAssets(project.projectId).filter((a) => a.deliverableType === "storyboard_frame" && a.approval.state === "approved").length,
    needsImageShots.length,
  );

  for (const asset of store.listAssets(project.projectId).filter((a) => a.lineage === "current" && a.qcStatus !== "pass")) {
    syntheticAuthoritativePass(store, project.projectId, asset.assetId);
  }
  const firstCostume = project.costumes[0]!;
  if (project.lookDevApprovalGate === "g1_only") {
    // Kling Element sources wait for G1 (Harsha doc WP2): refused before the lock.
    assert.throws(() => prepareElementSources(store, project, firstCostume.characterCode, firstCostume.code), /G1 is not locked/);
  }
  const g1Written = recordLookDevG1IfReady(store, project, "harsha.studio");
  const pkg = readLookDevPackageSummary(store, project);
  assert.ok(g1Written, pkg.blockers.join("; ") || "G1 not written");
  assert.ok(readG1(store, project.projectId)?.locked);
  if (project.lookDevApprovalGate === "g1_only") {
    // After the lock, every look yields design + views + costume sources, all from the G1-locked set.
    const locked = new Set(readG1(store, project.projectId)!.assetIds);
    for (const costume of project.costumes) {
      const element = prepareElementSources(store, project, costume.characterCode, costume.code);
      assert.equal(element.videoGeneration, false);
      assert.ok(element.sources.length >= 3, `${costume.code} has too few element sources`);
      for (const source of element.sources) assert.ok(locked.has(source.assetId), `${source.assetId} is not in the G1 set`);
    }
  }

  const inventory = writeDeliverableInventory(store, project.projectId);
  assert.ok(inventory.rows.some((r) => r.deliverableType === "storyboard_frame"));
  const packet = reviewPacket(store, project.projectId, project);
  assert.ok(packet.stageSnapshot);
  assert.equal(packet.stageSnapshot?.g1Locked, true);

  const blockedProps = await runPropReferences({ project }, deps);
  assert.equal(blockedProps.attempts, 0);
});

test("TLL mocked E2E: stale upstream blocks storyboard; failed costume blocks props", async () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "tll-e2e-stale-")));
  const deps = tllWorkflowDeps(store);

  await bootstrapTllLookDev(store, deps, project);
  const costume = await runCostumeReference(
    { project, characterCode: "CHAR_KAVYA", costumeCode: "KAVYA_DAY_01" },
    deps,
  );
  const costumeAsset = costume.assets[0]!;
  const propsBlocked = await runPropReferences({ project }, deps);
  assert.equal(propsBlocked.status, "blocked");
  assert.match(propsBlocked.message, /approved|unresolved|not been generated/i);

  assert.equal(await studioApprove(store, project, costumeAsset.assetId), 200);
  store.invalidateDependentsOf(project.projectId, [costumeAsset.assetId]);
  const storyboard = await runStoryboardFrames({ project, shotCode: "SCENE_01_SH010" }, deps);
  assert.equal(storyboard.attempts, 0);
  assert.match(storyboard.message, /costume|look|scene key|approved|accepted/i);
});

test("TLL mocked E2E: continuePastExpressions stops at props until costumes are studio-approved", async () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "tll-e2e-gate-")));
  const deps = tllWorkflowDeps(store);
  await bootstrapTllLookDev(store, deps, project);
  await runCostumeReference({ project, characterCode: "CHAR_KAVYA", costumeCode: "KAVYA_DAY_01" }, deps);
  const halted = await advancePipeline(deps, project, "CHAR_KAVYA", {
    continuePastExpressions: true,
    autoStartExpressions: true,
  });
  if (project.lookDevApprovalGate === "g1_only") {
    // Only G1 needs a person: a QC-passed costume lets the pipeline go on to props.
    assert.equal(halted.stage, "props", halted.message);
  } else {
    assert.equal(halted.stage, "costume_started");
    assert.match(halted.message, /approved|props were not started/i);
  }
});