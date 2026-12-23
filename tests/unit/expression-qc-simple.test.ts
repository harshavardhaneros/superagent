import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildImageChecklist } from "../../src/qc/checklist-v2.ts";
import {
  EXPRESSION_QC_CHECKLIST_VERSION,
  detectExpressionChecklistVersion,
} from "../../src/qc/expression-checklist.ts";
import { actionableRepairFailures } from "../../src/qc/failure-classification.ts";
import { buildTargetedRepairPrompt } from "../../src/qc/repair-prompt.ts";
import { verdictFrom } from "../../src/qc/review.ts";
import { projectFixtureSchema, type QcReport } from "../../src/schemas.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));

const refs = [{
  assetId: "ast_ref",
  sha256: "abc",
  role: "character_identity",
  approved: true,
  lineage: "current" as const,
  deliverableType: "character_reference_sheet",
  view: "front",
}];

function checklist(expressionId: string) {
  return buildImageChecklist({
    deliverableType: "expression_set",
    project,
    entityCode: "CHAR_KAVYA",
    expressionId,
    references: refs,
  });
}

function semanticIds(rows: ReturnType<typeof checklist>) {
  return rows.filter((row) => row.checkable && row.kind !== "technical" && !["image_readable", "aspect_ratio", "not_blank", "no_unwanted_text", "no_watermark"].includes(row.item)).map((row) => row.item);
}

test("v2_simple checklist has exactly two semantic mandatory checks", () => {
  const items = checklist("sad");
  assert.deepEqual(semanticIds(items).sort(), ["character_identity", "requested_expression_present"]);
  assert.equal(items.some((row) => row.item === "expression_eyes"), false);
  assert.equal(items.some((row) => row.item === "mark_side"), false);
});

test("correct identity and expression with technical pass yields pass", () => {
  const items = checklist("happy");
  const answers = items.filter((row) => row.checkable).map((row) => ({
    mustPass: row.mustPass,
    answer: row.item.startsWith("expression_") || row.item === "character_identity" || row.item === "requested_expression_present"
      ? ("pass" as const)
      : ("pass" as const),
  }));
  assert.equal(verdictFrom(answers), "pass");
});

test("wrong expression fails without requiring tear or brow detail items", () => {
  const items = checklist("sad");
  const report: QcReport = {
    assetId: "ast_x",
    verdict: "fail",
    reviewer: "qc-reviewer",
    sawGenerationPrompt: false,
    checklistVersion: EXPRESSION_QC_CHECKLIST_VERSION,
    createdAt: new Date().toISOString(),
    answers: [
      { item: "character_identity", mustPass: true, answer: "pass", evidence: "Same Kavya as reference.", source: "visual" },
      { item: "requested_expression_present", mustPass: true, answer: "fail", evidence: "Face reads happy, not sad.", source: "visual" },
      { item: "image_readable", mustPass: true, answer: "pass", evidence: "Readable png.", source: "deterministic" },
    ],
  };
  const failures = actionableRepairFailures({ report, checklist: items, evaluation: null });
  assert.equal(failures.length, 1);
  assert.equal(failures[0]?.item, "requested_expression_present");
  const repair = buildTargetedRepairPrompt({
    project,
    asset: { deliverableType: "expression_set", entityCode: "CHAR_KAVYA", view: "sad" },
    report,
    checklist: items,
    references: refs,
  });
  assert.match(repair.prompt, /visible expression/i);
});

test("mandatory not_visible stays repair-ineligible", () => {
  const items = checklist("neutral");
  const report: QcReport = {
    assetId: "ast_x",
    verdict: "fail",
    reviewer: "qc-reviewer",
    sawGenerationPrompt: false,
    createdAt: new Date().toISOString(),
    answers: [
      { item: "character_identity", mustPass: true, answer: "not_visible", evidence: "Face too occluded to compare identity.", source: "visual" },
      { item: "requested_expression_present", mustPass: true, answer: "pass", evidence: "Neutral read.", source: "visual" },
    ],
  };
  assert.equal(actionableRepairFailures({ report, checklist: items, evaluation: null }).length, 0);
});

test("detectExpressionChecklistVersion distinguishes historical v1", () => {
  assert.equal(detectExpressionChecklistVersion({ answers: [{ item: "expression_eyes" }] }), "v1_detailed");
  assert.equal(detectExpressionChecklistVersion({ answers: [{ item: "character_identity" }] }), "v2_simple");
});