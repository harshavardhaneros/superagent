import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import {
  listExpressionVisionBatches,
  loadExpressionQcDashboardData,
  PAGE_BUILD,
  PENDING_AUTHORIZED_REEVAL_ASSET_IDS,
} from "../../src/review/expression-qc-dashboard-data.ts";
import { resolveExpressionVisionReevalProjectDir } from "../../src/review/expression-vision-reeval-display.ts";
import { needsLocalData } from "../helpers/local-data.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const BATCH_ID = "evq_2026-12-16T10-23-24-158Z_3a79de19";

/**
 * The dashboard reads a live outputs folder, and later runs on THE_LAST_LETTER (a new CHAR_KAVYA design and
 * reference view on 2026-12-18) correctly made the batch's Kavya expressions stale. These tests check how the
 * dashboard renders that batch, so they run on a private copy restored to the state the batch was evaluated
 * against: assets created after the batch are dropped, and the batch's assets and their references are current.
 * The real outputs folder is never written.
 */
function batchSnapshotStore(): FileAssetStore {
  const root = mkdtempSync(join(tmpdir(), "expr-dashboard-"));
  const projectDir = join(root, "THE_LAST_LETTER");
  cpSync(join("outputs", "THE_LAST_LETTER"), projectDir, { recursive: true });
  const batchDir = join(projectDir, "expression-vision-reeval", BATCH_ID);
  const summary = JSON.parse(readFileSync(join(batchDir, "batch-summary.json"), "utf8")) as { analysisRows: Array<{ assetId: string }> };
  // The batch id carries its start time: evq_2026-12-16T10-23-24-158Z_… → 2026-12-16T10:23:24.158Z.
  const [, day, hh, mm, ss, ms] = /^evq_(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z/.exec(BATCH_ID)!;
  const batchStartedAt = `${day}T${hh}:${mm}:${ss}.${ms}Z`;
  const manifestPath = join(projectDir, "manifest.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { projectId: string; assets: Array<{ assetId: string; createdAt: string; lineage: string; referenceAssetIds?: string[] }> };
  const batchIds = new Set(summary.analysisRows.map((row) => row.assetId));
  const live = manifest.assets.filter((asset) => asset.createdAt <= batchStartedAt);
  const current = new Set(batchIds);
  for (const asset of live) if (batchIds.has(asset.assetId)) for (const ref of asset.referenceAssetIds ?? []) current.add(ref);
  manifest.assets = live.map((asset) => (current.has(asset.assetId) ? { ...asset, lineage: "current" } : asset));
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  return new FileAssetStore(root);
}

// Without the local THE_LAST_LETTER run every test below is skipped, so an empty store stands in.
const store = needsLocalData("outputs/THE_LAST_LETTER").skip ? new FileAssetStore(mkdtempSync(join(tmpdir(), "expr-dashboard-"))) : batchSnapshotStore();
test.after(() => rmSync(store.root, { recursive: true, force: true }));

test("dashboard discovers latest batch and matches batch-summary counts", needsLocalData("outputs/THE_LAST_LETTER"), () => {
  const visionDir = resolveExpressionVisionReevalProjectDir(store.root, "THE_LAST_LETTER");
  const batches = listExpressionVisionBatches(visionDir);
  assert.ok(batches.some((row) => row.batchId === "evq_2026-12-16T10-23-24-158Z_3a79de19"));
  const payload = loadExpressionQcDashboardData({ store, projectId: "THE_LAST_LETTER", project });
  assert.equal(payload.selectedBatchId, "evq_2026-12-16T10-23-24-158Z_3a79de19");
  assert.equal(payload.assets.length, 10);
  assert.equal(payload.summary.verdicts.pass, 7);
  assert.equal(payload.summary.verdicts.fail, 3);
  assert.equal(payload.summary.needsReconcileCount, 0);
  assert.equal(payload.summary.uncertainCount, 2);
  assert.match(payload.build, /expression-qc-dashboard-v5/);
  assert.ok(payload.v2SimpleBatchId);
  assert.ok(payload.assets.every((a) => a.v2Simple.verdict === "pass" && a.v2Simple.status === "complete"));
  assert.equal(payload.v2SimplePreflight.checklistVersion, "v2_simple");
  assert.equal(payload.v2SimplePreflight.visionCallCount, 0);
  assert.ok(payload.assets[0]?.v1Vision.batchId);
  assert.ok(payload.assets[0]?.v2SimpleChecklist.length > 0);
  const any = payload.assets[0];
  assert.equal(any?.checklistVersion, "v1_detailed");
  assert.ok(any?.semanticSimple.characterIdentity || any?.semanticSimple.expressionPresent);
});

test("dashboard separates original qc from vision and flags pending re-eval assets", needsLocalData("outputs/THE_LAST_LETTER"), () => {
  const payload = loadExpressionQcDashboardData({ store, projectId: "THE_LAST_LETTER", project });
  for (const id of PENDING_AUTHORIZED_REEVAL_ASSET_IDS) {
    const card = payload.assets.find((row) => row.assetId === id);
    assert.ok(card?.pendingAuthorizedReeval);
    assert.equal(card?.outcome, "fail_uncertain");
  }
  const sad = payload.assets.find((row) => row.assetId === "ast_61157af2-b41d-4777-a079-5cdf3a4bb28a");
  assert.equal(sad?.outcome, "fail_genuine");
  assert.match(sad?.failureHeadline ?? "", /expression_eyes/);
});

test("each asset has vision checklist rows with expected and evidence", needsLocalData("outputs/THE_LAST_LETTER"), () => {
  const payload = loadExpressionQcDashboardData({ store, projectId: "THE_LAST_LETTER", project });
  for (const card of payload.assets) {
    assert.ok(card.visionChecklist.length > 0, card.assetId);
    const exprRow = card.visionChecklist.find((row) => row.item === "expression_eyes" || row.item === "image_readable");
    assert.ok(exprRow);
    assert.ok(exprRow.expected.length > 3);
    assert.ok(card.originalChecklist.length > 0);
    assert.equal(card.visionReeval.hashMatch, true);
  }
});

test("historical batch selection loads only that batch files", needsLocalData("outputs/THE_LAST_LETTER"), () => {
  const batchId = "evq_2026-12-16T10-23-24-158Z_3a79de19";
  const payload = loadExpressionQcDashboardData({ store, projectId: "THE_LAST_LETTER", project, batchId });
  assert.equal(payload.selectedBatchId, batchId);
  assert.equal(payload.summary.assetFiles, 10);
});

test("mark_side validator cascade appears as uncertain with execution-failed evidence", needsLocalData("outputs/THE_LAST_LETTER"), () => {
  const payload = loadExpressionQcDashboardData({ store, projectId: "THE_LAST_LETTER", project });
  const happy = payload.assets.find((row) => row.assetId === "ast_ffbca5fd-ae3c-4730-ae1a-bc824689465f");
  const failed = happy?.visionChecklist.find((row) => row.item === "identity_matches_reference");
  assert.ok(failed?.evidence.includes("Vision reviewer execution failed"));
  assert.equal(happy?.visionReeval.semanticAvailable, false);
});