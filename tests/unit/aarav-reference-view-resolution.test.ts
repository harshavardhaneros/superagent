import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { AUTHORITATIVE_QC_FILENAME, PLACEHOLDER_QC_FILENAME, readEffectiveQcReport } from "../../src/qc/authoritative-qc.ts";
import { bodyProportionsNotApplicableReason, adjustReferenceViewChecks } from "../../src/qc/reference-view-checklist.ts";
import { buildImageChecklist } from "../../src/qc/checklist-v2.ts";
import { markSideEvidenceContradictory } from "../../src/qc/mark-evidence.ts";
import { inspectMarkSideForReferenceView } from "../../src/qc/mark-side-inspection.ts";
import { assessStoredImage } from "../../src/qc/enforce.ts";
import { parseSupplementalChecks } from "../../src/qc/promote-supplemental.ts";
import { qcQualifies, readG1 } from "../../src/workflows/gates.ts";
import { patternedPng } from "../../src/image/png.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { needsLocalData } from "../helpers/local-data.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/aarav-demo/project.json", "utf8")));
const refs = [{
  assetId: "ast_parent",
  sha256: "a".repeat(64),
  role: "character_identity" as const,
  approved: true,
  lineage: "current" as const,
  deliverableType: "character_design",
}];

test("reference_view_v2_simple has two semantic items and view-specific orientation", () => {
  for (const view of ["front", "profile", "back", "three_quarter"] as const) {
    const checklist = buildImageChecklist({
      deliverableType: "character_reference_sheet",
      project,
      entityCode: "AARAV",
      referenceView: view,
      references: refs,
    });
    const semantic = checklist.filter((row) => row.kind !== "technical" && !["image_readable", "aspect_ratio", "not_blank", "no_unwanted_text", "no_watermark", "colour_match", "format"].includes(row.item));
    assert.deepEqual(semantic.map((r) => r.item).sort(), ["character_identity", "requested_view_match"]);
    assert.equal(checklist.some((row) => row.item === "appearance_proportions"), false);
    const orient = checklist.find((row) => row.item === "requested_view_match");
    assert.ok(orient?.expected);
  }
});

test("reference_view_v2_simple checklist excludes legacy mark_side rows from supplemental payloads", () => {
  const rawPath = "outputs/AARAV_DEMO/qc-vision-raw-reference-3.1-pro/ast_cfa448a7-5ebc-43b8-929e-6187ca3cf4ae.json";
  if (!existsSync(rawPath)) return;
  const checks = parseSupplementalChecks(rawPath);
  const cl = buildImageChecklist({
    deliverableType: "character_reference_sheet",
    project,
    entityCode: "AARAV",
    referenceView: "front",
    references: refs,
  });
  const ids = new Set(cl.filter((entry) => entry.checkable).map((entry) => entry.item));
  assert.ok(checks.some((c) => c.item === "mark_side"));
  assert.equal(ids.has("mark_side"), false);
  assert.ok(ids.has("character_identity"));
  assert.ok(ids.has("requested_view_match"));
});

test("mark_side contradictory profile evidence is flagged", () => {
  const ev = "A scar is visible on the screen-left eyebrow. The scar is not visible in this view.";
  assert.equal(markSideEvidenceContradictory(ev), true);
});

test("inspectMarkSide recommends human review when 3/4 fail conflicts with parent pass", () => {
  const inspection = inspectMarkSideForReferenceView({
    assetId: "ast_x",
    view: "three_quarter",
    targetBytes: patternedPng(),
    parentDesignPassedMarkSide: true,
    reviewerAnswer: "fail",
    reviewerEvidence: "No subtle scar on screen-left own-right eyebrow.",
  });
  assert.equal(inspection.recommendedMachineAnswer, "human_review_required");
});

test("promotion preserves placeholder qc.json and writes authoritative file", needsLocalData("outputs/AARAV_DEMO"), () => {
  const store = new FileAssetStore("outputs");
  const assetId = "ast_ff249c94-b27c-41d7-a69f-ce50e835fa84";
  const dir = join(store.projectDir("AARAV_DEMO"), "assets", assetId);
  assert.ok(existsSync(join(dir, PLACEHOLDER_QC_FILENAME)));
  const before = readFileSync(join(dir, PLACEHOLDER_QC_FILENAME), "utf8");
  const effective = readEffectiveQcReport(store.projectDir("AARAV_DEMO"), assetId);
  assert.ok(effective?.source === "authoritative" || existsSync(join(dir, AUTHORITATIVE_QC_FILENAME)));
  if (existsSync(join(dir, AUTHORITATIVE_QC_FILENAME))) {
    assert.equal(readFileSync(join(dir, PLACEHOLDER_QC_FILENAME), "utf8"), before);
    const asset = store.getAsset("AARAV_DEMO", assetId);
    assert.equal(qcQualifies(store, asset), asset.qcStatus === "pass");
  }
});

test("G1 remains blocked without studio approvals on all four views", needsLocalData("outputs/AARAV_DEMO"), () => {
  const root = mkdtempSync(join(tmpdir(), "aarav-g1-blocked-"));
  cpSync(join("outputs", "AARAV_DEMO"), join(root, "AARAV_DEMO"), { recursive: true });
  const g1 = join(root, "AARAV_DEMO", "g1.json");
  if (existsSync(g1)) unlinkSync(g1);
  const store = new FileAssetStore(root);
  for (const assetId of store.listAssets("AARAV_DEMO").filter((a) => a.deliverableType === "character_reference_sheet").map((a) => a.assetId)) {
    store.setApproval("AARAV_DEMO", assetId, { state: "pending" });
  }
  assert.equal(readG1(store, "AARAV_DEMO"), undefined);
});