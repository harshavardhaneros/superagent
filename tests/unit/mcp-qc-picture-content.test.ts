import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { buildGetQcPictureContent, buildGetQcPacketPayload } from "../../src/mcp/eros-qc-mcp.ts";
import { collectQcPacketImages } from "../../src/qc/get-qc-packet-for-asset.ts";
import { patternedPng } from "../../src/image/png.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/first-light-demo/project.json", "utf8")));

test("buildGetQcPictureContent returns MCP image block + metadata text (simulated)", () => {
  const bytes = patternedPng();
  const img = {
    role: "target" as const,
    label: "Target expression",
    assetId: "ast_target",
    sha256: "deadbeef",
    mimeType: "image/png",
    bytes,
  };
  const result = buildGetQcPictureContent(0, img);
  assert.equal(result.content.length, 2);
  assert.equal(result.content[0]!.type, "text");
  assert.equal(result.content[1]!.type, "image");
  const imageBlock = result.content[1] as { type: "image"; mimeType: string; data: string };
  assert.match(imageBlock.mimeType, /^image\//);
  assert.ok(imageBlock.data.length > 64);
  const meta = JSON.parse((result.content[0] as { text: string }).text);
  assert.equal(meta.delivery, "mcp_image_content");
  assert.equal(meta.picture_index, 0);
  assert.equal(meta.role, "target");
  assert.equal("data_base64" in meta, false);
});

test("packet collect includes target and reference roles with thumbnails", () => {
  const root = mkdtempSync(join(tmpdir(), "mcp-pic-"));
  const store = new FileAssetStore(root);
  const refBytes = patternedPng();
  const ref = store.saveAsset({
    projectId: project.projectId,
    deliverableType: "character_reference_sheet",
    entityCode: "MIRA",
    promptVersion: "1",
    recipeId: "character_reference_sheet",
    view: "front",
    modelId: "test",
    referenceAssetIds: [],
    width: 64,
    height: 80,
    mimeType: "image/png",
    bytes: refBytes,
    inputsHash: "r",
    qcStatus: "pass",
    revision: 1,
    promptText: "secret ref prompt",
  }, {
    assetId: "ref",
    verdict: "pass",
    answers: [],
    reviewer: "qc-reviewer",
    sawGenerationPrompt: false,
    createdAt: "2026-01-01T00:00:00.000Z",
  }, "t");
  const target = store.saveAsset({
    projectId: project.projectId,
    deliverableType: "expression_set",
    entityCode: "MIRA",
    promptVersion: "1",
    recipeId: "expression_set",
    view: "neutral",
    modelId: "test",
    referenceAssetIds: [ref.assetId],
    width: 64,
    height: 80,
    mimeType: "image/png",
    bytes: patternedPng(),
    inputsHash: "h",
    qcStatus: "fail",
    revision: 1,
    promptText: "secret target prompt",
  }, {
    assetId: "pending",
    verdict: "fail",
    answers: [],
    reviewer: "qc-reviewer",
    sawGenerationPrompt: false,
    createdAt: "2026-01-01T00:00:00.000Z",
  }, "t");
  const asset = store.getAsset(project.projectId, target.assetId);
  const refs = [{ assetId: ref.assetId, sha256: ref.sha256, role: "character_reference_view", approved: true, lineage: "current" as const, deliverableType: "character_reference_sheet" as const, view: "front" }];
  const targetBytes = store.readBytes(asset);
  const images = collectQcPacketImages({
    store,
    projectId: project.projectId,
    target: {
      assetId: asset.assetId,
      sha256: asset.sha256,
      mimeType: asset.mimeType,
      bytes: targetBytes,
      deliverableType: asset.deliverableType,
    },
    references: refs,
  });
  assert.ok(images.some((row) => row.role === "target"));
  assert.ok(images.some((row) => row.role === "reference"));
  const payload = buildGetQcPacketPayload(
    {
      store,
      project,
      reviewerMode: "claude_code_opus",
      reviewerConfigurationId: "claude_code_opus:claude-opus-5-5",
      resolvedModel: "claude-opus-5-5",
      persistAssetQc: false,
      answerDrafts: new Map(),
    },
    { project_id: project.projectId, level: "image_asset", target_id: asset.assetId },
  );
  assert.equal(payload.saw_generation_prompt, false);
  assert.ok(payload.pictures.length >= 2);
});