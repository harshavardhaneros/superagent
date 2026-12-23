import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { patternedPng } from "../../src/image/png.ts";
import { requiredExpressions } from "../../src/look/brief.ts";
import { projectFixtureSchema, type QcReport } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { requestElementSources } from "../../src/workflows/run.ts";
import { characterReferenceGateComplete, readG1, recordStudioG1IfReady } from "../../src/workflows/gates.ts";
import { g1AssetHashBound, g1LocksDownstreamProduction, isReferenceOnlyG1Record } from "../../src/workflows/g1-integrity.ts";
import { recordLookDevG1IfReady, readLookDevPackageSummary } from "../../src/workflows/lookdev-package.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const TECH = ["image_readable", "aspect_ratio", "not_blank", "no_unwanted_text", "no_watermark"] as const;

function passReport(assetId: string, extra: QcReport["answers"] = []): QcReport {
  return {
    assetId,
    verdict: "pass",
    reviewer: "qc-reviewer",
    sawGenerationPrompt: false,
    workflowState: "clear",
    createdAt: new Date().toISOString(),
    answers: [
      ...TECH.map((item) => ({ item, mustPass: true, answer: "pass" as const, evidence: "Technical ok.", source: "deterministic" as const })),
      { item: "character_identity", mustPass: true, answer: "pass", evidence: "Identity ok.", source: "visual" },
      ...extra,
    ],
  };
}

function studioApprove(store: FileAssetStore, asset: { assetId: string; sha256: string }) {
  store.setApproval(project.projectId, asset.assetId, {
    state: "approved",
    by: "alice",
    at: new Date().toISOString(),
    channel: "studio",
    approvedSha256: asset.sha256,
    decisionKind: "qc_pass",
  });
}

function save(store: FileAssetStore, input: Parameters<FileAssetStore["saveAsset"]>[0], qc = passReport("pending")) {
  const asset = store.saveAsset(input, qc, "g1-test");
  store.writeIndependentQc(project.projectId, asset.assetId, { ...qc, assetId: asset.assetId }, {
    assetId: asset.assetId,
    sha256: asset.sha256,
    inputsHash: asset.inputsHash,
    packetId: `pkt_${asset.assetId}`,
    lineage: "current",
    verdict: qc.verdict === "pass" || qc.verdict === "fix" || qc.verdict === "fail" ? qc.verdict : "fail",
    semanticAvailable: true,
    semanticallySelectable: false,
    storedReviewer: "qc-reviewer",
    independentReviewer: "qc-reviewer",
    sawGenerationPrompt: false,
    approvalWritten: false,
  });
  return asset;
}

function seedReferenceLibrary(store: FileAssetStore) {
  const ids: string[] = [];
  for (const character of project.characters) {
    const design = save(store, {
      projectId: project.projectId,
      deliverableType: "character_design",
      entityCode: character.code,
      promptVersion: "1",
      recipeId: "character_face",
      modelId: "test",
      referenceAssetIds: [],
      width: 64,
      height: 80,
      mimeType: "image/png",
      bytes: patternedPng(),
      inputsHash: `${character.code}-design`,
      qcStatus: "pass",
      revision: 1,
      promptText: "d",
    });
    ids.push(design.assetId);
    for (const view of ["front", "three_quarter", "back", "profile"] as const) {
      const ref = save(store, {
        projectId: project.projectId,
        deliverableType: "character_reference_sheet",
        entityCode: character.code,
        view,
        parentAssetId: design.assetId,
        referenceAssetIds: [design.assetId],
        promptVersion: "1",
        recipeId: "character_reference_sheet",
        modelId: "test",
        width: 64,
        height: 80,
        mimeType: "image/png",
        bytes: patternedPng(),
        inputsHash: `${character.code}-${view}`,
        qcStatus: "pass",
        revision: 1,
        promptText: "r",
      }, passReport("pending", [
        { item: "requested_view_match", mustPass: true, answer: "pass", evidence: "View ok.", source: "visual" },
        { item: "identity_matches_reference", mustPass: true, answer: "pass", evidence: "Identity ok.", source: "visual" },
      ]));
      studioApprove(store, ref);
      ids.push(ref.assetId);
    }
  }
  return ids;
}

function seedLookDevRemainder(store: FileAssetStore) {
  const ids: string[] = [];
  for (const character of project.characters) {
    for (const expression of requiredExpressions(project, character)) {
      const ex = save(store, {
        projectId: project.projectId,
        deliverableType: "expression_set",
        entityCode: character.code,
        view: expression.id,
        promptVersion: "1",
        recipeId: "expression_set",
        modelId: "test",
        referenceAssetIds: [],
        width: 64,
        height: 80,
        mimeType: "image/png",
        bytes: patternedPng(),
        inputsHash: `${character.code}-${expression.id}`,
        qcStatus: "pass",
        revision: 1,
        promptText: "e",
      }, passReport("pending", [{ item: "requested_expression_present", mustPass: true, answer: "pass", evidence: "Expr ok.", source: "visual" }]));
      ids.push(ex.assetId);
    }
    for (const costume of project.costumes.filter((c) => c.characterCode === character.code)) {
      const c = save(store, {
        projectId: project.projectId,
        deliverableType: "costume_reference",
        entityCode: costume.code,
        promptVersion: "1",
        recipeId: "costume_design",
        modelId: "test",
        referenceAssetIds: [],
        width: 64,
        height: 80,
        mimeType: "image/png",
        bytes: patternedPng(),
        inputsHash: costume.code,
        qcStatus: "pass",
        revision: 1,
        promptText: "c",
      }, passReport("pending", [{ item: "costume_story_day", mustPass: true, answer: "pass", evidence: "Costume ok.", source: "visual" }]));
      ids.push(c.assetId);
    }
  }
  for (const prop of project.props) {
    ids.push(save(store, {
      projectId: project.projectId,
      deliverableType: "prop_reference",
      entityCode: prop.code,
      promptVersion: "1",
      recipeId: "prop_design",
      modelId: "test",
      referenceAssetIds: [],
      width: 64,
      height: 80,
      mimeType: "image/png",
      bytes: patternedPng(),
      inputsHash: prop.code,
      qcStatus: "pass",
      revision: 1,
      promptText: "p",
    }, passReport("pending", [{ item: "prop_object_design", mustPass: true, answer: "pass", evidence: "Prop ok.", source: "visual" }])).assetId);
  }
  for (const location of project.locations) {
    ids.push(save(store, {
      projectId: project.projectId,
      deliverableType: "location_design",
      entityCode: location.code,
      promptVersion: "1",
      recipeId: "location_design",
      modelId: "test",
      referenceAssetIds: [],
      width: 64,
      height: 80,
      mimeType: "image/png",
      bytes: patternedPng(),
      inputsHash: location.code,
      qcStatus: "pass",
      revision: 1,
      promptText: "l",
    }, passReport("pending", [{ item: "location_layout", mustPass: true, answer: "pass", evidence: "Loc ok.", source: "visual" }])).assetId);
  }
  for (const scene of project.scenes) {
    ids.push(save(store, {
      projectId: project.projectId,
      deliverableType: "scene_key",
      entityCode: scene.code,
      promptVersion: "1",
      recipeId: "scene_key",
      modelId: "test",
      referenceAssetIds: [],
      width: 64,
      height: 80,
      mimeType: "image/png",
      bytes: patternedPng(),
      inputsHash: scene.code,
      qcStatus: "pass",
      revision: 1,
      promptText: "s",
    }, passReport("pending", [{ item: "scene_key_location", mustPass: true, answer: "pass", evidence: "Scene ok.", source: "visual" }])).assetId);
  }
  return ids;
}

function seedFullPackage(store: FileAssetStore) {
  const ids = seedReferenceLibrary(store);
  return [...ids, ...seedLookDevRemainder(store)];
}

test("reference views alone cannot create G1 under g1_only", () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "g1-")));
  seedReferenceLibrary(store);
  assert.equal(project.characters.every((c) => characterReferenceGateComplete(store, project, c.code)), true);
  assert.equal(recordStudioG1IfReady(store, project, "CHAR_KAVYA", "alice"), false);
  assert.equal(readG1(store, project.projectId), undefined);
});

test("expressions alone cannot create G1 without full look-dev package", () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "g1-")));
  seedReferenceLibrary(store);
  const character = project.characters[0]!;
  for (const expression of requiredExpressions(project, character)) {
    save(store, {
      projectId: project.projectId,
      deliverableType: "expression_set",
      entityCode: character.code,
      view: expression.id,
      promptVersion: "1",
      recipeId: "expression_set",
      modelId: "test",
      referenceAssetIds: [],
      width: 64,
      height: 80,
      mimeType: "image/png",
      bytes: patternedPng(),
      inputsHash: expression.id,
      qcStatus: "pass",
      revision: 1,
      promptText: "e",
    }, passReport("pending", [{ item: "requested_expression_present", mustPass: true, answer: "pass", evidence: "ok", source: "visual" }]));
  }
  assert.equal(recordLookDevG1IfReady(store, project, "alice"), false);
});

test("missing costumes props locations or scene keys block G1", () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "g1-")));
  seedReferenceLibrary(store);
  const summary = readLookDevPackageSummary(store, project);
  assert.equal(summary.complete, false);
  assert.ok(summary.blockers.some((b) => /expression|Costume|Prop|Location|Scene/i.test(b)));
});

test("failed required asset blocks G1", () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "g1-")));
  const ids = seedFullPackage(store);
  const failId = ids[0]!;
  writeFileSync(join(store.projectDir(project.projectId), "assets", failId, "qc.json"), JSON.stringify({
    ...passReport(failId),
    verdict: "fail",
    answers: [...passReport(failId).answers.map((a) => (a.item === "character_identity" ? { ...a, answer: "fail" as const } : a))],
  }, null, 2));
  store.setWorkflowState(project.projectId, failId, "clear");
  const manifest = store.listAssets(project.projectId).map((a) => (a.assetId === failId ? { ...a, qcStatus: "fail" as const } : a));
  writeFileSync(join(store.projectDir(project.projectId), "manifest.json"), JSON.stringify({ projectId: project.projectId, assets: manifest }, null, 2));
  assert.equal(recordLookDevG1IfReady(store, project, "alice"), false);
});

test("unresolved mandatory QC blocks G1", () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "g1-")));
  seedFullPackage(store);
  const asset = store.listAssets(project.projectId).find((a) => a.deliverableType === "prop_reference")!;
  const report = passReport(asset.assetId, [{ item: "prop_object_design", mustPass: true, answer: "not_visible", evidence: "Unknown.", source: "visual" }]);
  writeFileSync(join(store.projectDir(project.projectId), "assets", asset.assetId, "qc.json"), JSON.stringify(report, null, 2));
  assert.equal(readLookDevPackageSummary(store, project).complete, false);
  assert.equal(recordLookDevG1IfReady(store, project, "alice"), false);
});

test("needs_person blocks G1", () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "g1-")));
  seedFullPackage(store);
  const asset = store.listAssets(project.projectId).find((a) => a.deliverableType === "character_design")!;
  store.setWorkflowState(project.projectId, asset.assetId, "needs_person");
  assert.equal(readLookDevPackageSummary(store, project).complete, false);
  assert.equal(recordLookDevG1IfReady(store, project, "alice"), false);
});

test("complete QC-passed package can reach G1 via recordLookDevG1IfReady only", () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "g1-")));
  seedFullPackage(store);
  const summary = readLookDevPackageSummary(store, project);
  assert.equal(summary.complete, true);
  assert.equal(recordStudioG1IfReady(store, project, "CHAR_KAVYA", "alice"), false);
  assert.equal(recordLookDevG1IfReady(store, project, "alice"), true);
  const g1 = readG1(store, project.projectId)!;
  assert.equal(g1LocksDownstreamProduction(store, project, g1), true);
  assert.equal(g1.assetIds.length, summary.assetIds.length);
  assert.ok(g1.assetIds.every((id) => g1AssetHashBound(store, project.projectId, id)));
  assert.equal(recordLookDevG1IfReady(store, project, "alice"), true);
});

function referenceViewIds(store: FileAssetStore) {
  return store
    .listAssets(project.projectId)
    .filter((a) => a.deliverableType === "character_reference_sheet")
    .map((a) => a.assetId);
}

test("reference-only g1 on disk does not lock downstream production", () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "g1-")));
  seedReferenceLibrary(store);
  const refIds = referenceViewIds(store);
  assert.equal(refIds.length, project.characters.length * 4);
  const partial = { locked: true as const, channel: "studio" as const, by: "legacy", assetIds: refIds, qcChanged: false as const };
  writeFileSync(join(store.projectDir(project.projectId), "g1.json"), JSON.stringify(partial, null, 2));
  assert.equal(isReferenceOnlyG1Record(store, project, partial), true);
  assert.equal(g1LocksDownstreamProduction(store, project, partial), false);
});

test("downstream element sources blocked until authoritative G1", () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "g1-")));
  seedReferenceLibrary(store);
  assert.throws(() => requestElementSources(store, project, "CHAR_KAVYA"), /G1 is not locked/i);
  seedLookDevRemainder(store);
  assert.equal(recordLookDevG1IfReady(store, project, "reviewer"), true);
  assert.doesNotThrow(() => requestElementSources(store, project, "CHAR_KAVYA"));
});

test("upgrading to full G1 archives reference-only snapshot", () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "g1-")));
  seedReferenceLibrary(store);
  writeFileSync(join(store.projectDir(project.projectId), "g1.json"), JSON.stringify({
    locked: true,
    channel: "studio",
    by: "legacy",
    assetIds: referenceViewIds(store),
    qcChanged: false,
  }, null, 2));
  seedLookDevRemainder(store);
  assert.equal(recordLookDevG1IfReady(store, project, "alice"), true);
  assert.equal(existsSync(join(store.projectDir(project.projectId), "g1.archived-reference-only.json")), true);
});