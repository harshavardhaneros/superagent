import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { projectFixtureSchema } from "../../packages/contracts/src/schemas.ts";
import { worldBibleQcContext } from "../../src/qc/world-bible-qc-context.ts";
import { referenceViewsForProject } from "../../src/workflows/gates.ts";
import type { AssetRecord } from "../../src/schemas.ts";

test("worldBibleQcContext includes character marks and stage for expression asset", () => {
  const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
  const asset: AssetRecord = {
    assetId: "ast_test",
    projectId: project.projectId,
    deliverableType: "expression_set",
    entityCode: "CHAR_KAVYA",
    view: "angry",
    promptVersion: "1",
    recipeId: "expression_set",
    modelId: "test",
    referenceAssetIds: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    width: 64,
    height: 80,
    mimeType: "image/png",
    filePath: "x",
    byteLength: 1,
    sha256: "a".repeat(64),
    inputsHash: "b",
    qcStatus: "fail",
    workflowState: "clear",
    revision: 1,
    approval: { state: "pending" },
    lineage: "current",
  };
  const ctx = worldBibleQcContext({ project, asset, expressionId: "angry" });
  assert.equal(ctx.stage, "character_expression");
  assert.ok(ctx.character?.marks);
  assert.equal(ctx.requestedDeliverable.expressionId, "angry");
  assert.ok(ctx.evaluationDimensions.length >= 4);
  assert.equal(ctx.expression?.id, "angry");
});

test("THE BLUE HOUR requires five reference views including true profiles", () => {
  const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/THE_BLUE_HOUR/project.json", "utf8")));
  assert.deepEqual(referenceViewsForProject(project), [
    "front",
    "three_quarter",
    "profile_left",
    "profile_right",
    "back",
  ]);
});