import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildImageChecklist, type ApprovedReference } from "../../src/qc/checklist-v2.ts";
import { EXPRESSION_QC_CHECKLIST_VERSION } from "../../src/qc/expression-checklist.ts";
import { mandatoryItemBlocksQualification, mandatoryItemSatisfied } from "../../src/qc/applicability.ts";
import { resolveTaskQcMetadata, CHECKLIST_VERSION_CHARACTER_DESIGN, CHECKLIST_VERSION_REFERENCE_VIEW } from "../../src/qc/task-qc-registry.ts";
import { verdictFrom } from "../../src/qc/review.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { lookDevHumanGate, qcQualifies, selectedDesign, sheetStartBlock } from "../../src/workflows/gates.ts";
import { patternedPng } from "../../src/image/png.ts";
import type { QcReport } from "../../src/schemas.ts";

const lastLetter = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const firstLight = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/first-light-demo/project.json", "utf8")));

const ref = (partial: Partial<ApprovedReference> & Pick<ApprovedReference, "assetId" | "role">): ApprovedReference => ({
  sha256: `sha-${partial.assetId}`,
  approved: true,
  lineage: "current",
  deliverableType: "character_reference_sheet",
  ...partial,
});

test("v2_simple expression checklist is not used for costume or design deliverables", () => {
  const design = buildImageChecklist({ deliverableType: "character_design", project: lastLetter, entityCode: "CHAR_KAVYA", references: [] });
  const costume = buildImageChecklist({
    deliverableType: "costume_reference",
    project: firstLight,
    entityCode: "MIRA",
    references: [ref({ assetId: "id1", role: "character_identity" })],
  });
  assert.equal(design.some((row) => row.item === "requested_expression_present"), false);
  assert.equal(costume.some((row) => row.item === "requested_expression_present"), false);
  assert.equal(design.some((row) => row.item === "character_traits_and_marks"), true);
  assert.equal(design.some((row) => row.item === "film_style"), false);
  assert.equal(costume.some((row) => row.item === "costume_story_day"), true);
});

test("task metadata versions resolve per deliverable type", () => {
  assert.equal(resolveTaskQcMetadata("character_design").checklistVersion, CHECKLIST_VERSION_CHARACTER_DESIGN);
  assert.equal(resolveTaskQcMetadata("character_reference_sheet").checklistVersion, CHECKLIST_VERSION_REFERENCE_VIEW);
  assert.equal(resolveTaskQcMetadata("expression_set").checklistVersion, EXPRESSION_QC_CHECKLIST_VERSION);
  assert.equal(resolveTaskQcMetadata("scene_key").taskType, "scene_key");
});

test("reference view checklist includes requested_view_match and not expression micro-items", () => {
  const list = buildImageChecklist({
    deliverableType: "character_reference_sheet",
    project: lastLetter,
    entityCode: "CHAR_KAVYA",
    referenceView: "back",
    references: [ref({ assetId: "design1", role: "character_identity" })],
  });
  assert.ok(list.some((row) => row.item === "requested_view_match" && /back/i.test(row.expected)));
  assert.equal(list.some((row) => row.item === "expression_eyes"), false);
});

test("lenient applicability: not_applicable satisfies mandatory items", () => {
  assert.equal(mandatoryItemSatisfied(true, "not_applicable"), true);
  assert.equal(mandatoryItemBlocksQualification(true, "not_applicable"), false);
  assert.equal(verdictFrom([{ mustPass: true, answer: "not_applicable" }]), "pass");
});

test("wrong expression still fails; harmless variation passes in verdict logic", () => {
  assert.equal(
    verdictFrom([
      { mustPass: true, answer: "pass" },
      { mustPass: true, answer: "fail" },
    ]),
    "fail",
  );
  assert.equal(
    verdictFrom([
      { mustPass: true, answer: "pass" },
      { mustPass: false, answer: "fail" },
    ]),
    "fix",
  );
});

test("g1_only selects QC-pass design without studio approval", () => {
  const dir = mkdtempSync(join(tmpdir(), "eros-g1only-"));
  const store = new FileAssetStore(dir);
  const passReport: QcReport = {
    assetId: "pending",
    verdict: "pass",
    reviewer: "qc-reviewer",
    sawGenerationPrompt: false,
    workflowState: "clear",
    checklistVersion: CHECKLIST_VERSION_CHARACTER_DESIGN,
    taskType: "character_design",
    createdAt: new Date().toISOString(),
    answers: [
      { item: "image_readable", mustPass: true, answer: "pass", evidence: "Readable png.", source: "deterministic" },
      { item: "aspect_ratio", mustPass: true, answer: "pass", evidence: "Ratio ok.", source: "deterministic" },
      { item: "not_blank", mustPass: true, answer: "pass", evidence: "Not blank.", source: "deterministic" },
      { item: "no_unwanted_text", mustPass: true, answer: "pass", evidence: "No text.", source: "deterministic" },
      { item: "no_watermark", mustPass: true, answer: "pass", evidence: "No watermark.", source: "deterministic" },
      { item: "character_traits_and_marks", mustPass: true, answer: "pass", evidence: "Matches bible.", source: "visual" },
      { item: "character_design_consistency", mustPass: true, answer: "pass", evidence: "No defects.", source: "visual" },
    ],
  };
  const saved = store.saveAsset({
    projectId: lastLetter.projectId,
    deliverableType: "character_design",
    entityCode: "CHAR_KAVYA",
    promptVersion: "v1",
    recipeId: "character_face",
    modelId: "test",
    referenceAssetIds: [],
    width: 96,
    height: 128,
    mimeType: "image/png",
    bytes: patternedPng(),
    inputsHash: "in-hash",
    qcStatus: "pass",
    workflowState: "clear",
    revision: 1,
    promptText: "design",
  }, passReport, "test");
  assert.equal(lookDevHumanGate(lastLetter), "g1_only");
  const picked = selectedDesign(store, lastLetter.projectId, "CHAR_KAVYA", lastLetter);
  assert.equal(picked?.assetId, saved.assetId);
  assert.equal(sheetStartBlock(store, lastLetter.projectId, picked!, lastLetter), undefined);
  assert.equal(qcQualifies(store, picked!), true);
});