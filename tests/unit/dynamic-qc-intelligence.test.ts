import assert from "node:assert/strict";
import test from "node:test";
import { buildImageChecklist } from "../../src/qc/checklist-v2.ts";
import { EXPRESSION_QC_CHECKLIST_VERSION } from "../../src/qc/expression-checklist.ts";
import { buildTargetedRepairPrompt } from "../../src/qc/repair-prompt.ts";
import { nextRepairStep, controlledRepairStep } from "../../src/qc/repair.ts";
import { STILL_IMAGE_REPAIR_POLICY } from "../../src/qc/repair-policy.ts";
import { lookDevHumanGate } from "../../src/workflows/gates.ts";
import { projectFixtureSchema, type QcReport } from "../../src/schemas.ts";
import { readFileSync } from "node:fs";

const lastLetter = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));

function expressionChecklist(expressionId: string) {
  return buildImageChecklist({
    deliverableType: "expression_set",
    project: lastLetter,
    entityCode: "CHAR_KAVYA",
    expressionId,
    references: [{ assetId: "ast_ref", sha256: "abc", role: "character_identity", approved: true, lineage: "current", deliverableType: "character_reference_sheet", view: "front" }],
  });
}

test("angry and happy expression checklists use v2 semantic ids", () => {
  const angry = expressionChecklist("angry");
  const happy = expressionChecklist("happy");
  assert.ok(angry.some((row) => row.item === "requested_expression_present" && /angry/i.test(row.expected)));
  assert.ok(happy.some((row) => row.item === "requested_expression_present" && /happy/i.test(row.expected)));
  assert.equal(angry.some((row) => row.item === "expression_match"), false);
  assert.equal(angry.some((row) => row.item === "expression_eyes"), false);
  assert.equal(angry.some((row) => row.item === "framing" && /wide shot/i.test(row.expected)), false);
});

test("repair prompt targets requested_expression_present only", () => {
  const checklist = expressionChecklist("happy");
  const report: QcReport = {
    assetId: "ast_test",
    verdict: "fail",
    reviewer: "qc-reviewer",
    sawGenerationPrompt: false,
    checklistVersion: EXPRESSION_QC_CHECKLIST_VERSION,
    createdAt: new Date().toISOString(),
    answers: [
      { item: "character_identity", mustPass: true, answer: "pass", evidence: "Same face as reference.", source: "vision" },
      { item: "requested_expression_present", mustPass: true, answer: "fail", evidence: "Face reads angry not happy.", source: "vision" },
    ],
  };
  const built = buildTargetedRepairPrompt({
    project: lastLetter,
    asset: { deliverableType: "expression_set", entityCode: "CHAR_KAVYA", view: "happy" },
    report,
    checklist,
    references: [],
  });
  assert.match(built.prompt, /visible expression|requested/i);
  assert.ok(built.failedItemIds.includes("requested_expression_present"));
});

test("three total attempts enforced server-side", () => {
  assert.equal(STILL_IMAGE_REPAIR_POLICY.maxAttempts, 3);
  const stop = nextRepairStep({
    verdict: "fail",
    completedAttempts: 3,
    maxAttempts: 3,
    sameRequestRepeated: true,
    promptRevised: true,
    editConfigured: false,
    alternativeModelConfigured: false,
    responseLost: false,
    targetedRegenOnly: true,
  });
  assert.equal(stop.action, "needs_person");
});

test("passing QC stops further repair calls", () => {
  const accept = controlledRepairStep({
    verdict: "pass",
    completedAttempts: 1,
    maxAttempts: 3,
    sameRequestRepeated: false,
    promptRevised: false,
    editConfigured: true,
    alternativeModelConfigured: false,
    responseLost: false,
    targetedRegenOnly: true,
  });
  assert.equal(accept.action, "accept");
});

test("lookDevHumanGate still requires g1 for last letter fixture path", () => {
  assert.equal(lookDevHumanGate(lastLetter), "g1_only");
});