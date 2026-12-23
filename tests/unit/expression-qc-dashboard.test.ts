import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const store = new FileAssetStore("outputs");

test("dashboard discovers latest batch and matches batch-summary counts", () => {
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

test("dashboard separates original qc from vision and flags pending re-eval assets", () => {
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

test("each asset has vision checklist rows with expected and evidence", () => {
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

test("historical batch selection loads only that batch files", () => {
  const batchId = "evq_2026-12-16T10-23-24-158Z_3a79de19";
  const payload = loadExpressionQcDashboardData({ store, projectId: "THE_LAST_LETTER", project, batchId });
  assert.equal(payload.selectedBatchId, batchId);
  assert.equal(payload.summary.assetFiles, 10);
});

test("mark_side validator cascade appears as uncertain with execution-failed evidence", () => {
  const payload = loadExpressionQcDashboardData({ store, projectId: "THE_LAST_LETTER", project });
  const happy = payload.assets.find((row) => row.assetId === "ast_ffbca5fd-ae3c-4730-ae1a-bc824689465f");
  const failed = happy?.visionChecklist.find((row) => row.item === "identity_matches_reference");
  assert.ok(failed?.evidence.includes("Vision reviewer execution failed"));
  assert.equal(happy?.visionReeval.semanticAvailable, false);
});