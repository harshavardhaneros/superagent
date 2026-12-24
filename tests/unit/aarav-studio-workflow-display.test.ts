import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { deriveAaravReferenceStudioDisplay } from "../../src/review/aarav-reference-display.ts";
import { recordReviewDecision, ReviewRefusal } from "../../src/review/decisions.ts";
import { summarizeG1Eligibility } from "../../src/review/g1-eligibility.ts";
import { readEffectiveQcReport } from "../../src/qc/authoritative-qc.ts";
import { readQcEvaluation } from "../../src/qc/enforce.ts";
import { readSupplementalVisionHint } from "../../src/qc/promote-supplemental.ts";
import { referenceLibraryReady, readG1, recordStudioG1IfReady, technicalQualifies } from "../../src/workflows/gates.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { needsLocalData } from "../helpers/local-data.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/aarav-demo/project.json", "utf8")));
const sharedStore = new FileAssetStore("outputs");
const FOUR = [
  "ast_cfa448a7-5ebc-43b8-929e-6187ca3cf4ae",
  "ast_a81bb496-217f-48e4-ba7d-25d8f782de37",
  "ast_ff249c94-b27c-41d7-a69f-ce50e835fa84",
  "ast_5ee95253-0ceb-4a06-a6be-cdb02222b616",
] as const;

function isolatedAaravStore(): FileAssetStore {
  const root = mkdtempSync(join(tmpdir(), "aarav-studio-"));
  cpSync(join("outputs", "AARAV_DEMO"), join(root, "AARAV_DEMO"), { recursive: true });
  const g1 = join(root, "AARAV_DEMO", "g1.json");
  if (existsSync(g1)) unlinkSync(g1);
  return new FileAssetStore(root);
}

/** Tests use a temp copy so live Studio approvals on outputs/AARAV_DEMO do not change expectations. */
function resetStudioApprovals(store: FileAssetStore, assetIds: readonly string[]) {
  for (const assetId of assetIds) {
    store.setApproval("AARAV_DEMO", assetId, { state: "pending" });
  }
}

function displayFor(store: FileAssetStore, assetId: string) {
  const asset = store.getAsset("AARAV_DEMO", assetId);
  const dir = store.projectDir("AARAV_DEMO");
  return deriveAaravReferenceStudioDisplay({
    asset,
    report: readEffectiveQcReport(dir, assetId)?.report,
    evaluation: readQcEvaluation(dir, assetId),
    markVerification: null,
    supplementalVision: readSupplementalVisionHint(dir, assetId),
  });
}

test("automated QC pass produces QC PASS on Aarav reference views", needsLocalData("outputs/AARAV_DEMO"), () => {
  const store = isolatedAaravStore();
  resetStudioApprovals(store, [FOUR[0]!]);
  const display = displayFor(store, FOUR[0]!);
  assert.equal(display.primaryTitle, "QC PASS");
});

test("automated mark_side uncertainty produces NEEDS HUMAN REVIEW", needsLocalData("outputs/AARAV_DEMO"), () => {
  const store = isolatedAaravStore();
  resetStudioApprovals(store, [FOUR[1]!]);
  const display = displayFor(store, FOUR[1]!);
  assert.equal(display.primaryTitle, "NEEDS HUMAN REVIEW");
});

test("profile with automated identity uncertainty produces NEEDS HUMAN REVIEW", needsLocalData("outputs/AARAV_DEMO"), () => {
  const store = isolatedAaravStore();
  resetStudioApprovals(store, [FOUR[3]!]);
  const display = displayFor(store, FOUR[3]!);
  assert.equal(display.primaryTitle, "NEEDS HUMAN REVIEW");
});

test("automated mark_side failure does not block Studio approval when technical checks pass", needsLocalData("outputs/AARAV_DEMO"), () => {
  const store = isolatedAaravStore();
  const assetId = FOUR[1]!;
  resetStudioApprovals(store, [assetId]);
  assert.equal(technicalQualifies(store, store.getAsset("AARAV_DEMO", assetId)), true);
  const result = recordReviewDecision(store, { projectId: "AARAV_DEMO", assetId, decision: "approve", reviewer: "harsha", note: "Visually acceptable three-quarter reference." });
  assert.equal(result.asset.approval.state, "approved");
});

test("human rejection keeps reference view out of G1", needsLocalData("outputs/AARAV_DEMO"), () => {
  const store = isolatedAaravStore();
  const assetId = FOUR[1]!;
  recordReviewDecision(store, { projectId: "AARAV_DEMO", assetId, decision: "reject", reviewer: "harsha", note: "Wrong brow scar placement." });
  store.setApproval("AARAV_DEMO", assetId, { ...store.getAsset("AARAV_DEMO", assetId).approval, channel: "studio" });
  assert.equal(recordStudioG1IfReady(store, project, "AARAV", "harsha"), false);
});

test("G1 remains blocked until all four reference views have Studio approval", needsLocalData("outputs/AARAV_DEMO"), () => {
  const store = isolatedAaravStore();
  resetStudioApprovals(store, FOUR);
  const summary = summarizeG1Eligibility(store, project, "AARAV");
  assert.equal(summary.canRecordG1, false);
  assert.equal(readG1(store, "AARAV_DEMO"), undefined);
});

test("G1 becomes eligible after all four technical passes and Studio approvals", needsLocalData("outputs/AARAV_DEMO"), () => {
  const store = isolatedAaravStore();
  resetStudioApprovals(store, FOUR);
  for (const assetId of FOUR) {
    recordReviewDecision(store, { projectId: "AARAV_DEMO", assetId, decision: "approve", reviewer: "harsha", note: "Accepted for reference library." });
    store.setApproval("AARAV_DEMO", assetId, { ...store.getAsset("AARAV_DEMO", assetId).approval, state: "approved", by: "harsha", channel: "studio", at: new Date().toISOString() });
    store.setWorkflowState("AARAV_DEMO", assetId, "clear");
  }
  assert.equal(recordStudioG1IfReady(store, project, "AARAV", "harsha"), true);
  assert.equal(referenceLibraryReady(store, project, "AARAV").ready, true);
});

test("expressions blocked before G1 and available after G1 without auto-start", needsLocalData("outputs/AARAV_DEMO"), () => {
  const store = isolatedAaravStore();
  resetStudioApprovals(store, FOUR);
  assert.equal(referenceLibraryReady(store, project, "AARAV").ready, false);
  for (const assetId of FOUR) {
    recordReviewDecision(store, { projectId: "AARAV_DEMO", assetId, decision: "approve", reviewer: "harsha", note: "Accepted for reference library." });
    store.setApproval("AARAV_DEMO", assetId, { ...store.getAsset("AARAV_DEMO", assetId).approval, state: "approved", by: "harsha", channel: "studio", at: new Date().toISOString() });
  }
  const expressionsBefore = store.listAssets("AARAV_DEMO").filter((a) => a.deliverableType === "expression_set").length;
  recordStudioG1IfReady(store, project, "AARAV", "harsha");
  assert.equal(referenceLibraryReady(store, project, "AARAV").ready, true);
  const expressionsAfter = store.listAssets("AARAV_DEMO").filter((a) => a.deliverableType === "expression_set").length;
  assert.equal(expressionsAfter, expressionsBefore, "Recording G1 must not start expression generation");
});

test("hard technical failure cannot be approved", needsLocalData("outputs/AARAV_DEMO"), () => {
  const store = isolatedAaravStore();
  const asset = store.getAsset("AARAV_DEMO", FOUR[1]!);
  store.setLineage("AARAV_DEMO", asset.assetId, "stale");
  assert.throws(
    () => recordReviewDecision(store, { projectId: "AARAV_DEMO", assetId: asset.assetId, decision: "approve", reviewer: "harsha" }),
    ReviewRefusal,
  );
});

test("Studio approval records reviewer on audit trail", needsLocalData("outputs/AARAV_DEMO"), () => {
  const store = isolatedAaravStore();
  const assetId = FOUR[2]!;
  resetStudioApprovals(store, [assetId]);
  const asset = store.getAsset("AARAV_DEMO", assetId);
  const { audit } = recordReviewDecision(store, { projectId: "AARAV_DEMO", assetId, decision: "approve", reviewer: "harsha.v", note: "Back view accepted." });
  assert.equal(audit.reviewer, "harsha.v");
  assert.equal(audit.assetId, assetId);
  assert.equal(asset.sha256.length, 64);
});