import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { buildGetQcPacketPayload, mergeAnswers } from "../../src/mcp/eros-qc-mcp.ts";
import { recordQcMiss } from "../../src/qc/miss.ts";
import { patternedPng } from "../../src/image/png.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/first-light-demo/project.json", "utf8")));

test("get_qc_packet MCP handler includes base64 image bytes (mock store)", async () => {
  const root = mkdtempSync(join(tmpdir(), "mcp-qc-"));
  const store = new FileAssetStore(root);
  const bytes = patternedPng();
  const saved = store.saveAsset({
    projectId: project.projectId,
    deliverableType: "expression_set",
    entityCode: "MIRA",
    promptVersion: "1",
    recipeId: "expression_set",
    view: "neutral",
    modelId: "test",
    referenceAssetIds: [],
    width: 64,
    height: 80,
    mimeType: "image/png",
    bytes,
    inputsHash: "h",
    qcStatus: "fail",
    revision: 1,
    promptText: "prompt",
  }, {
    assetId: "x",
    verdict: "fail",
    answers: [{ item: "image_readable", mustPass: true, answer: "pass", evidence: "Readable PNG image bytes.", source: "deterministic" }],
    reviewer: "qc-reviewer",
    sawGenerationPrompt: false,
    createdAt: "2026-01-01T00:00:00.000Z",
  }, "t");
  const ctx = {
    store,
    project,
    reviewerMode: "claude_code_opus" as const,
    reviewerConfigurationId: "claude_code_opus:claude-opus-5-5",
    resolvedModel: "claude-opus-5-5",
    persistAssetQc: false,
    answerDrafts: new Map(),
  };
  const payload = buildGetQcPacketPayload(ctx, { project_id: project.projectId, level: "image_asset", target_id: saved.assetId });
  assert.equal(payload.pictures[0].fetch_with, "get_qc_picture");
  assert.equal(payload.pictures[0].picture_index, 0);
  assert.equal(payload.saw_generation_prompt, false);
  const jsonLen = JSON.stringify(payload).length;
  assert.ok(jsonLen < 500_000, `MCP packet should fit Claude tool limits (${jsonLen} chars)`);
});

test("mergeAnswers: later answers override drafts (v2multi add_qc_answers)", () => {
  const a = { item: "character_identity", answer: "pass" as const, evidence: "Matches reference face.", confidence: 0.9 };
  const b = { ...a, answer: "fail" as const, evidence: "Face drift from reference." };
  const merged = mergeAnswers([a], [b]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0]!.answer, "fail");
});

test("recordQcMiss appends jsonl under project dir", () => {
  const dir = mkdtempSync(join(tmpdir(), "miss-"));
  const miss = recordQcMiss(dir, {
    assetId: "ast_x",
    packetId: "p".repeat(64),
    item: "character_identity",
    description: "Wrong ring hand after QC pass.",
    cause: "reviewer_judgment",
    correctiveAction: "Add mark-side checklist emphasis.",
    regressionTest: "tests/unit/mcp-qc-tools.test.ts",
  });
  assert.ok(miss.recordedAt);
  assert.ok(readFileSync(join(dir, "qc-misses.jsonl"), "utf8").includes("ast_x"));
});