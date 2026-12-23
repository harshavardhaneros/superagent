import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  assetRecordSchema,
  characterDesignInputSchema,
  DELIVERABLE_TYPES,
  projectFixtureSchema,
  qcReportSchema,
} from "../../packages/contracts/src/index.ts";

test("contracts export deliverable types unchanged", () => {
  assert.ok(DELIVERABLE_TYPES.includes("character_design"));
  assert.ok(DELIVERABLE_TYPES.includes("frame_patch"));
  assert.ok(DELIVERABLE_TYPES.includes("user_upload"), "user-supplied photos (the \"your photos\" way in)");
  assert.equal(DELIVERABLE_TYPES.length, 16);
});

test("TLL fixture still parses through shared project schema", () => {
  const raw = JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8"));
  const project = projectFixtureSchema.parse(raw);
  assert.equal(project.projectId, "THE_LAST_LETTER");
  assert.equal(project.lookDevApprovalGate, "g1_only");
});

test("production re-export matches contracts for sample shapes", async () => {
  const fromProduction = await import("../../src/schemas.ts");
  assert.equal(fromProduction.DELIVERABLE_TYPES.length, DELIVERABLE_TYPES.length);
  const qc = qcReportSchema.parse({
    assetId: "ast_test",
    verdict: "pass",
    answers: [
      {
        item: "image_readable",
        mustPass: true,
        answer: "pass",
        evidence: "Readable image for contract test.",
        source: "deterministic",
      },
    ],
    reviewer: "qc-reviewer",
    sawGenerationPrompt: false,
    createdAt: new Date().toISOString(),
  });
  assert.equal(qc.verdict, "pass");
  characterDesignInputSchema.parse({
    project: projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8"))),
    characterCode: "CHAR_KAVYA",
  });
  assetRecordSchema.parse({
    assetId: "ast_x",
    projectId: "THE_LAST_LETTER",
    deliverableType: "character_design",
    entityCode: "CHAR_KAVYA",
    promptVersion: "1",
    recipeId: "character_face",
    modelId: "gemini-nano-banana-3",
    referenceAssetIds: [],
    createdAt: new Date().toISOString(),
    width: 512,
    height: 512,
    mimeType: "image/png",
    filePath: "/tmp/x.png",
    byteLength: 100,
    sha256: "a".repeat(64),
    inputsHash: "b".repeat(64),
    qcStatus: "pass",
    revision: 1,
    approval: { state: "pending" },
    reused: false,
    lineage: "current",
  });
});