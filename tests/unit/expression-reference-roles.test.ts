import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildImageChecklist } from "../../src/qc/checklist-v2.ts";
import { referenceQcRole } from "../../src/qc/reference-roles.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));

test("reference sheets on expression targets map to character_reference_view role", () => {
  assert.equal(referenceQcRole({ deliverableType: "character_reference_sheet", view: "front" }, "expression_set"), "character_reference_view");
  assert.equal(referenceQcRole({ deliverableType: "character_reference_sheet", view: "front" }, "character_design"), "character_identity");
});

test("expression checklist is checkable with TLL-style role=reference reference sheets only (simulated)", () => {
  const refs = ["front", "three_quarter", "profile", "back"].map((view, i) => ({
    assetId: `ast_sheet_${i}`,
    sha256: `sha_${i}`,
    role: referenceQcRole({ deliverableType: "character_reference_sheet", view }, "expression_set"),
    approved: true,
    lineage: "current" as const,
    deliverableType: "character_reference_sheet" as const,
    view,
  }));
  const items = buildImageChecklist({
    deliverableType: "expression_set",
    project,
    entityCode: "CHAR_KAVYA",
    expressionId: "surprised",
    references: refs,
  });
  const identity = items.find((row) => row.item === "character_identity");
  assert.ok(identity);
  assert.equal(identity!.checkable, true);
  assert.equal(identity!.referenceAssetIds!.length, 4);
  const expression = items.find((row) => row.item === "requested_expression_present");
  assert.ok(expression);
  assert.equal(expression!.referenceAssetIds!.length, 1);
  assert.equal(expression!.referenceAssetIds![0], "ast_sheet_0");
});