import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { patternedPng } from "../../src/image/png.ts";
import { promoteAuthoritativeQc } from "../../src/qc/authoritative-qc.ts";
import { recordCreativeAcceptance } from "../../src/review/creative-acceptance.ts";
import { recordReviewDecision, ReviewRefusal } from "../../src/review/decisions.ts";
import { projectFixtureSchema, type AssetRecord, type QcReport } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { readG1, recordStudioG1IfReady } from "../../src/workflows/gates.ts";
import { referenceViewStudioQualification } from "../../src/qc/view-qualification.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const TECH = ["image_readable", "aspect_ratio", "not_blank", "no_unwanted_text", "no_watermark"] as const;

function techPass(): Array<QcReport["answers"][number]> {
  return TECH.map((item) => ({ item, mustPass: true, answer: "pass" as const, evidence: "Technical check passed.", source: "deterministic" as const }));
}

function saveDesign(store: FileAssetStore, characterCode: string) {
  const bytes = patternedPng();
  const asset = store.saveAsset(
    {
      projectId: project.projectId,
      deliverableType: "character_design",
      entityCode: characterCode,
      promptVersion: "1.0.0",
      recipeId: "character_face",
      modelId: "gemini-nano-banana-3",
      referenceAssetIds: [],
      width: 768,
      height: 1024,
      mimeType: "image/png",
      bytes,
      inputsHash: `design-${characterCode}`,
      qcStatus: "pass",
      revision: 1,
      promptText: "design",
      designOptionId: "test-option",
    },
    { assetId: "pending", verdict: "pass", answers: techPass(), reviewer: "qc-reviewer", sawGenerationPrompt: false, createdAt: new Date().toISOString() },
    "test",
  );
  store.setApproval(project.projectId, asset.assetId, { state: "approved", by: "tester", at: new Date().toISOString(), channel: "studio", approvedSha256: asset.sha256, decisionKind: "qc_pass" });
  return asset;
}

function attachEvaluation(store: FileAssetStore, asset: AssetRecord, report: QcReport) {
  store.writeIndependentQc(project.projectId, asset.assetId, { ...report, assetId: asset.assetId }, {
    assetId: asset.assetId,
    sha256: asset.sha256,
    inputsHash: asset.inputsHash,
    packetId: `pkt_${asset.assetId}`,
    lineage: asset.lineage,
    verdict: report.verdict === "pass" || report.verdict === "fix" || report.verdict === "fail" ? report.verdict : "fail",
    semanticAvailable: true,
    semanticallySelectable: false,
    storedReviewer: "qc-reviewer",
    independentReviewer: "qc-reviewer",
    sawGenerationPrompt: false,
    approvalWritten: false,
  });
}

function saveRef(store: FileAssetStore, characterCode: string, designId: string, view: string, extraAnswers: QcReport["answers"], verdict: QcReport["verdict"]) {
  const bytes = patternedPng();
  const report: QcReport = {
    assetId: "pending",
    verdict,
    answers: [...techPass(), ...extraAnswers],
    reviewer: "qc-reviewer",
    sawGenerationPrompt: false,
    createdAt: new Date().toISOString(),
  };
  const asset = store.saveAsset(
    {
      projectId: project.projectId,
      deliverableType: "character_reference_sheet",
      entityCode: characterCode,
      view,
      parentAssetId: designId,
      referenceAssetIds: [designId],
      promptVersion: "1.0.0",
      recipeId: "character_reference_sheet",
      modelId: "gemini-nano-banana-3",
      width: 768,
      height: 1024,
      mimeType: "image/png",
      bytes,
      inputsHash: `${view}-${characterCode}`,
      qcStatus: verdict,
      revision: 1,
      promptText: "synthetic reference portrait for integration test",
    },
    report,
    "test",
  );
  attachEvaluation(store, asset, { ...report, assetId: asset.assetId });
  return store.getAsset(project.projectId, asset.assetId);
}

function seedEightViews(store: FileAssetStore, kavyaThreeQuarterReport: QcReport) {
  const kDesign = saveDesign(store, "CHAR_KAVYA");
  const aDesign = saveDesign(store, "CHAR_ARJUN");
  for (const view of ["front", "back", "profile"] as const) {
    saveRef(store, "CHAR_KAVYA", kDesign.assetId, view, [{ item: "identity_matches_reference", mustPass: true, answer: "pass", evidence: "Identity matches.", source: "visual" }], "pass");
    saveRef(store, "CHAR_ARJUN", aDesign.assetId, view, [{ item: "identity_matches_reference", mustPass: true, answer: "pass", evidence: "Identity matches.", source: "visual" }], "pass");
  }
  saveRef(store, "CHAR_KAVYA", kDesign.assetId, "three_quarter", kavyaThreeQuarterReport.answers.filter((a) => !TECH.includes(a.item as typeof TECH[number])), kavyaThreeQuarterReport.verdict);
  saveRef(store, "CHAR_ARJUN", aDesign.assetId, "three_quarter", [{ item: "identity_matches_reference", mustPass: true, answer: "pass", evidence: "Identity matches.", source: "visual" }], "pass");
}

test("1. QC pass + Studio approval succeeds", () => {
  const root = mkdtempSync(join(tmpdir(), "ll-cacc-"));
  const store = new FileAssetStore(root);
  const design = saveDesign(store, "CHAR_KAVYA");
  const asset = saveRef(store, "CHAR_KAVYA", design.assetId, "front", [{ item: "identity_matches_reference", mustPass: true, answer: "pass", evidence: "Matches.", source: "visual" }], "pass");
  recordReviewDecision(store, { projectId: project.projectId, assetId: asset.assetId, decision: "approve", reviewer: "alice" });
  store.setApproval(project.projectId, asset.assetId, { ...store.getAsset(project.projectId, asset.assetId).approval, channel: "studio", decisionKind: "qc_pass" });
  assert.equal(store.getAsset(project.projectId, asset.assetId).approval.state, "approved");
});

test("2–4. Creative failure acceptance preserves QC FAIL", () => {
  const root = mkdtempSync(join(tmpdir(), "ll-cacc-"));
  const store = new FileAssetStore(root);
  const design = saveDesign(store, "CHAR_KAVYA");
  const asset = saveRef(store, "CHAR_KAVYA", design.assetId, "three_quarter", [
    { item: "film_style", mustPass: true, answer: "fail", evidence: "Slightly softer contrast than bible.", source: "visual" },
  ], "fail");
  const before = JSON.parse(readFileSync(join(store.projectDir(project.projectId), "assets", asset.assetId, "qc.json"), "utf8")) as QcReport;
  recordCreativeAcceptance(store, {
    projectId: project.projectId,
    project,
    assetId: asset.assetId,
    reviewer: "alice",
    reason: "Accept softer contrast for this reference.",
    acknowledgedItemIds: ["film_style"],
  });
  const after = JSON.parse(readFileSync(join(store.projectDir(project.projectId), "assets", asset.assetId, "qc.json"), "utf8")) as QcReport;
  assert.equal(after.verdict, "fail");
  assert.deepEqual(after.answers.find((a) => a.item === "film_style")?.answer, "fail");
  assert.equal(before.verdict, after.verdict);
  assert.equal(store.getAsset(project.projectId, asset.assetId).approval.decisionKind, "accepted_with_deviation");
});

test("4. Acceptance cannot cover failed items that were not acknowledged", () => {
  const root = mkdtempSync(join(tmpdir(), "ll-cacc-"));
  const store = new FileAssetStore(root);
  const design = saveDesign(store, "CHAR_KAVYA");
  const asset = saveRef(store, "CHAR_KAVYA", design.assetId, "front", [
    { item: "film_style", mustPass: true, answer: "fail", evidence: "Contrast drift.", source: "visual" },
    { item: "body_proportions", mustPass: true, answer: "fail", evidence: "Slightly wider shoulders.", source: "visual" },
  ], "fail");
  assert.throws(() => recordCreativeAcceptance(store, {
    projectId: project.projectId,
    project,
    assetId: asset.assetId,
    reviewer: "alice",
    reason: "Only accepting one deviation.",
    acknowledgedItemIds: ["film_style"],
  }), ReviewRefusal);
});

test("5. Empty acceptance reason is rejected", () => {
  const root = mkdtempSync(join(tmpdir(), "ll-cacc-"));
  const store = new FileAssetStore(root);
  const design = saveDesign(store, "CHAR_KAVYA");
  const asset = saveRef(store, "CHAR_KAVYA", design.assetId, "front", [{ item: "film_style", mustPass: true, answer: "fail", evidence: "Style drift.", source: "visual" }], "fail");
  assert.throws(() => recordCreativeAcceptance(store, {
    projectId: project.projectId,
    project,
    assetId: asset.assetId,
    reviewer: "alice",
    reason: "short",
    acknowledgedItemIds: ["film_style"],
  }), ReviewRefusal);
});

test("6. Watermark failure cannot be accepted", () => {
  const root = mkdtempSync(join(tmpdir(), "ll-cacc-"));
  const store = new FileAssetStore(root);
  const design = saveDesign(store, "CHAR_KAVYA");
  const asset = saveRef(store, "CHAR_KAVYA", design.assetId, "front", [], "fail");
  const qcPath = join(store.projectDir(project.projectId), "assets", asset.assetId, "qc.json");
  const qc = JSON.parse(readFileSync(qcPath, "utf8")) as QcReport;
  qc.answers = qc.answers.map((a) => a.item === "no_watermark" ? { ...a, answer: "fail", evidence: "A high-contrast mark was measured in a corner." } : a);
  qc.verdict = "fail";
  writeFileSync(qcPath, JSON.stringify(qc, null, 2));
  const qual = referenceViewStudioQualification(store, project, store.getAsset(project.projectId, asset.assetId));
  assert.equal(qual.status, "blocked_hard_failure");
  assert.throws(() => recordCreativeAcceptance(store, {
    projectId: project.projectId,
    project,
    assetId: asset.assetId,
    reviewer: "alice",
    reason: "Trying to bypass watermark.",
    acknowledgedItemIds: ["no_watermark"],
  }), ReviewRefusal);
});

test("7. Identity mismatch cannot be accepted", () => {
  const root = mkdtempSync(join(tmpdir(), "ll-cacc-"));
  const store = new FileAssetStore(root);
  const design = saveDesign(store, "CHAR_KAVYA");
  const asset = saveRef(store, "CHAR_KAVYA", design.assetId, "front", [
    { item: "character_identity", mustPass: true, answer: "fail", evidence: "Face does not match.", source: "visual" },
  ], "fail");
  assert.throws(() => recordCreativeAcceptance(store, {
    projectId: project.projectId,
    project,
    assetId: asset.assetId,
    reviewer: "alice",
    reason: "Accept identity mismatch anyway.",
    acknowledgedItemIds: ["character_identity"],
  }), ReviewRefusal);
});

test("8. Mandatory not_visible cannot be accepted", () => {
  const root = mkdtempSync(join(tmpdir(), "ll-cacc-"));
  const store = new FileAssetStore(root);
  const design = saveDesign(store, "CHAR_KAVYA");
  const asset = saveRef(store, "CHAR_KAVYA", design.assetId, "front", [
    { item: "mark_side", mustPass: true, answer: "not_visible", evidence: "Mark not visible.", source: "visual" },
  ], "fail");
  assert.throws(() => recordCreativeAcceptance(store, {
    projectId: project.projectId,
    project,
    assetId: asset.assetId,
    reviewer: "alice",
    reason: "Accept missing mark.",
    acknowledgedItemIds: ["mark_side"],
  }), ReviewRefusal);
});

test("9. Image readability failure cannot be accepted", () => {
  const root = mkdtempSync(join(tmpdir(), "ll-cacc-"));
  const store = new FileAssetStore(root);
  const design = saveDesign(store, "CHAR_KAVYA");
  const asset = saveRef(store, "CHAR_KAVYA", design.assetId, "front", [], "fail");
  const qcPath = join(store.projectDir(project.projectId), "assets", asset.assetId, "qc.json");
  const qc = JSON.parse(readFileSync(qcPath, "utf8")) as QcReport;
  qc.answers = qc.answers.map((a) => a.item === "image_readable" ? { ...a, answer: "fail", evidence: "Unreadable image file." } : a);
  writeFileSync(qcPath, JSON.stringify(qc, null, 2));
  assert.throws(() => recordCreativeAcceptance(store, {
    projectId: project.projectId,
    project,
    assetId: asset.assetId,
    reviewer: "alice",
    reason: "Accept corrupt file.",
    acknowledgedItemIds: ["image_readable"],
  }), ReviewRefusal);
});

test("10. False-positive correction uses new authoritative QC", () => {
  const root = mkdtempSync(join(tmpdir(), "ll-cacc-"));
  const store = new FileAssetStore(root);
  const design = saveDesign(store, "CHAR_KAVYA");
  const asset = saveRef(store, "CHAR_KAVYA", design.assetId, "front", [{ item: "identity_matches_reference", mustPass: true, answer: "pass", evidence: "Matches.", source: "visual" }], "fail");
  const qcPath = join(store.projectDir(project.projectId), "assets", asset.assetId, "qc.json");
  const placeholder = JSON.parse(readFileSync(qcPath, "utf8")) as QcReport;
  placeholder.answers = placeholder.answers.map((a) => a.item === "no_watermark" ? { ...a, answer: "fail", evidence: "Corner false positive." } : a);
  writeFileSync(qcPath, JSON.stringify(placeholder, null, 2));
  const evaluation = JSON.parse(readFileSync(join(store.projectDir(project.projectId), "qc-evaluations", `${asset.assetId}.json`), "utf8"));
  const corrected: QcReport = {
    ...placeholder,
    verdict: "pass",
    answers: placeholder.answers.map((a) => a.item === "no_watermark" ? { ...a, answer: "pass", evidence: "Corner remeasurement matches background." } : a),
  };
  const promoted = promoteAuthoritativeQc(store, {
    projectId: project.projectId,
    assetId: asset.assetId,
    report: corrected,
    evaluation: { ...evaluation, verdict: "pass", packetId: `pkt_${asset.assetId}_reeval` },
    promotedBy: "alice",
    reason: "Deterministic corner QC re-evaluation after false positive.",
    source: { kind: "policy_reassessment", packetId: `pkt_${asset.assetId}_reeval` },
  });
  assert.equal(promoted.promotion.preserved.unchanged, true);
  assert.equal(promoted.promotion.preserved.placeholderVerdict, "fail");
  assert.equal(JSON.parse(readFileSync(qcPath, "utf8")).verdict, "fail");
  assert.equal(promoted.asset.qcStatus, "pass");
});

test("13. Seven approved views plus one hard-blocked view do not satisfy G1", () => {
  const root = mkdtempSync(join(tmpdir(), "ll-cacc-"));
  const store = new FileAssetStore(root);
  const kDesign = saveDesign(store, "CHAR_KAVYA");
  const aDesign = saveDesign(store, "CHAR_ARJUN");
  const approve = (assetId: string) => store.setApproval(project.projectId, assetId, { state: "approved", by: "alice", at: new Date().toISOString(), channel: "studio", approvedSha256: store.getAsset(project.projectId, assetId).sha256, decisionKind: "qc_pass" });
  for (const view of ["front", "back", "profile"] as const) {
    approve(saveRef(store, "CHAR_KAVYA", kDesign.assetId, view, [{ item: "identity_matches_reference", mustPass: true, answer: "pass", evidence: "ok", source: "visual" }], "pass").assetId);
    approve(saveRef(store, "CHAR_ARJUN", aDesign.assetId, view, [{ item: "identity_matches_reference", mustPass: true, answer: "pass", evidence: "ok", source: "visual" }], "pass").assetId);
  }
  const blocked = saveRef(store, "CHAR_KAVYA", kDesign.assetId, "three_quarter", [{ item: "no_watermark", mustPass: true, answer: "fail", evidence: "mark", source: "deterministic" }], "fail");
  assert.equal(blocked.approval.state, "pending");
  approve(saveRef(store, "CHAR_ARJUN", aDesign.assetId, "three_quarter", [{ item: "identity_matches_reference", mustPass: true, answer: "pass", evidence: "ok", source: "visual" }], "pass").assetId);
  assert.equal(recordStudioG1IfReady(store, project, "CHAR_ARJUN", "alice"), false);
  assert.equal(readG1(store, project.projectId), undefined);
});

test("14. Eight valid approvals including creative acceptance do not record reference-only G1 under g1_only", () => {
  const root = mkdtempSync(join(tmpdir(), "ll-cacc-"));
  const store = new FileAssetStore(root);
  const kDesign = saveDesign(store, "CHAR_KAVYA");
  const aDesign = saveDesign(store, "CHAR_ARJUN");
  const approve = (assetId: string) => store.setApproval(project.projectId, assetId, { state: "approved", by: "alice", at: new Date().toISOString(), channel: "studio", approvedSha256: store.getAsset(project.projectId, assetId).sha256, decisionKind: "qc_pass" });
  for (const view of ["front", "back", "profile"] as const) {
    approve(saveRef(store, "CHAR_KAVYA", kDesign.assetId, view, [{ item: "identity_matches_reference", mustPass: true, answer: "pass", evidence: "ok", source: "visual" }], "pass").assetId);
    approve(saveRef(store, "CHAR_ARJUN", aDesign.assetId, view, [{ item: "identity_matches_reference", mustPass: true, answer: "pass", evidence: "ok", source: "visual" }], "pass").assetId);
  }
  approve(saveRef(store, "CHAR_ARJUN", aDesign.assetId, "three_quarter", [{ item: "identity_matches_reference", mustPass: true, answer: "pass", evidence: "ok", source: "visual" }], "pass").assetId);
  const creative = saveRef(store, "CHAR_KAVYA", kDesign.assetId, "three_quarter", [{ item: "film_style", mustPass: true, answer: "fail", evidence: "Softer grade.", source: "visual" }], "fail");
  recordCreativeAcceptance(store, { projectId: project.projectId, project, assetId: creative.assetId, reviewer: "alice", reason: "Accept softer grade on this view.", acknowledgedItemIds: ["film_style"] });
  store.setApproval(project.projectId, creative.assetId, { ...store.getAsset(project.projectId, creative.assetId).approval, channel: "studio" });
  assert.equal(recordStudioG1IfReady(store, project, "CHAR_KAVYA", "alice"), false);
  assert.equal(readG1(store, project.projectId), undefined);
});

test("15. Duplicate approval creates refusal not duplicate acceptance record", () => {
  const root = mkdtempSync(join(tmpdir(), "ll-cacc-"));
  const store = new FileAssetStore(root);
  const design = saveDesign(store, "CHAR_KAVYA");
  const asset = saveRef(store, "CHAR_KAVYA", design.assetId, "front", [{ item: "film_style", mustPass: true, answer: "fail", evidence: "drift", source: "visual" }], "fail");
  recordCreativeAcceptance(store, { projectId: project.projectId, project, assetId: asset.assetId, reviewer: "alice", reason: "Accepted once here.", acknowledgedItemIds: ["film_style"] });
  assert.throws(() => recordCreativeAcceptance(store, { projectId: project.projectId, project, assetId: asset.assetId, reviewer: "alice", reason: "Duplicate accept.", acknowledgedItemIds: ["film_style"] }), ReviewRefusal);
});

test("11. Stale asset hash invalidates creative acceptance qualification", () => {
  const root = mkdtempSync(join(tmpdir(), "ll-cacc-"));
  const store = new FileAssetStore(root);
  const design = saveDesign(store, "CHAR_KAVYA");
  const asset = saveRef(store, "CHAR_KAVYA", design.assetId, "front", [{ item: "film_style", mustPass: true, answer: "fail", evidence: "drift", source: "visual" }], "fail");
  recordCreativeAcceptance(store, { projectId: project.projectId, project, assetId: asset.assetId, reviewer: "alice", reason: "Accepted for test.", acknowledgedItemIds: ["film_style"] });
  const current = store.getAsset(project.projectId, asset.assetId);
  store.setApproval(project.projectId, asset.assetId, { ...current.approval, channel: "studio", approvedSha256: "stale-hash" });
  const qual = referenceViewStudioQualification(store, project, store.getAsset(project.projectId, asset.assetId));
  assert.equal(qual.status, "stale");
});

test("12. Changed parent lineage invalidates downstream qualification when stale", () => {
  const root = mkdtempSync(join(tmpdir(), "ll-cacc-"));
  const store = new FileAssetStore(root);
  const design = saveDesign(store, "CHAR_KAVYA");
  const asset = saveRef(store, "CHAR_KAVYA", design.assetId, "front", [{ item: "identity_matches_reference", mustPass: true, answer: "pass", evidence: "ok", source: "visual" }], "pass");
  store.invalidateDependentsOf(project.projectId, [design.assetId]);
  const qual = referenceViewStudioQualification(store, project, store.getAsset(project.projectId, asset.assetId));
  assert.equal(qual.status, "stale");
});

test("16. Refused approval does not alter qc.json", () => {
  const root = mkdtempSync(join(tmpdir(), "ll-cacc-"));
  const store = new FileAssetStore(root);
  const design = saveDesign(store, "CHAR_KAVYA");
  const asset = saveRef(store, "CHAR_KAVYA", design.assetId, "front", [], "fail");
  const qcPath = join(store.projectDir(project.projectId), "assets", asset.assetId, "qc.json");
  const before = readFileSync(qcPath, "utf8");
  assert.throws(() => recordReviewDecision(store, { projectId: project.projectId, assetId: asset.assetId, decision: "approve", reviewer: "alice" }), ReviewRefusal);
  assert.equal(readFileSync(qcPath, "utf8"), before);
});