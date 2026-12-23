import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildImageChecklist } from "../../src/qc/checklist-v2.ts";
import { REFERENCE_VIEW_QC_CHECKLIST_VERSION } from "../../src/qc/reference-view-semantic.ts";
import { adjustReferenceViewChecks } from "../../src/qc/reference-view-checklist.ts";
import { buildReferenceViewSemanticItems } from "../../src/qc/reference-view-semantic.ts";
import { resolveTaskQcMetadata } from "../../src/qc/task-qc-registry.ts";
import { verdictFrom } from "../../src/qc/review.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const kavya = project.characters.find((c) => c.code === "CHAR_KAVYA")!;
const refs = [{
  assetId: "ast_design",
  sha256: "b".repeat(64),
  role: "character_identity" as const,
  approved: true,
  lineage: "current" as const,
  deliverableType: "character_design" as const,
}];

function checklist(view: string) {
  return buildImageChecklist({
    deliverableType: "character_reference_sheet",
    project,
    entityCode: "CHAR_KAVYA",
    referenceView: view,
    references: refs,
  });
}

function semanticItems(view: string) {
  return checklist(view).filter((row) => row.kind !== "technical" && !["image_readable", "aspect_ratio", "not_blank", "no_unwanted_text", "no_watermark", "colour_match", "format"].includes(row.item));
}

test("reference_view_v2_simple version and item count", () => {
  assert.equal(resolveTaskQcMetadata("character_reference_sheet").checklistVersion, REFERENCE_VIEW_QC_CHECKLIST_VERSION);
  assert.deepEqual(semanticItems("front").map((r) => r.item).sort(), ["character_identity", "requested_view_match"]);
});

test("back view adjusts identity description; orientation still required", () => {
  const raw = buildReferenceViewSemanticItems({ project, character: kavya, referenceView: "back", identityIds: ["ast_design"] });
  const adjusted = adjustReferenceViewChecks(raw, "back");
  const identity = adjusted.find((r) => r.item === "character_identity");
  assert.ok(/behind/i.test(identity?.description ?? ""));
  const orient = adjusted.find((r) => r.item === "requested_view_match");
  assert.ok(/back/i.test(orient?.expected ?? ""));
});

test("wrong orientation fails verdict logic", () => {
  assert.equal(
    verdictFrom([
      { mustPass: true, answer: "fail" },
      { mustPass: true, answer: "pass" },
    ]),
    "fail",
  );
});

test("correct orientation with hidden face can still pass identity when assessable", () => {
  assert.equal(
    verdictFrom([
      { mustPass: true, answer: "pass" },
      { mustPass: true, answer: "pass" },
    ]),
    "pass",
  );
});

test("expression micro-items do not leak into reference view checklist", () => {
  assert.equal(checklist("profile").some((r) => r.item === "requested_expression_present"), false);
});

test("missing parent reference marks identity checkable with unavailable reason when no ids", () => {
  const raw = buildReferenceViewSemanticItems({ project, character: kavya, referenceView: "front", identityIds: [] });
  const identity = raw.find((r) => r.item === "character_identity");
  assert.equal(identity?.unavailableReason?.includes("No parent"), true);
});