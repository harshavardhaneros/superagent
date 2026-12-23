import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import { patternedPng } from "../../src/image/png.ts";
import { getQcPacketForAsset } from "../../src/qc/get-qc-packet-for-asset.ts";
import { recordIndependentQcVerdict } from "../../src/qc/record-independent-verdict.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";

test("recordIndependentQcVerdict uses same approved references as getQcPacketForAsset for expressions", () => {
  delete process.env.EROS_QC_CANONICAL_DESIGN_IDENTITY;
  const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "rec-qc-refs-")));
  const design = store.saveAsset(
    {
      projectId: project.projectId,
      deliverableType: "character_design",
      entityCode: "CHAR_KAVYA",
      promptVersion: "1",
      recipeId: "character_face",
      modelId: "test",
      referenceAssetIds: [],
      width: 64,
      height: 80,
      mimeType: "image/png",
      bytes: patternedPng(64, 80),
      inputsHash: "design-hash",
      qcStatus: "pass",
      revision: 1,
      promptText: "design prompt text here",
    },
    {
      assetId: "design",
      verdict: "pass",
      answers: [{ item: "image_readable", mustPass: true, answer: "pass", evidence: "Readable PNG image bytes.", source: "deterministic" }],
      reviewer: "image-qc-reviewer",
      sawGenerationPrompt: false,
      createdAt: "2026-01-01T00:00:00.000Z",
    },
    "test",
  );
  store.setApproval(project.projectId, design.assetId, {
    ...design.approval,
    state: "approved",
    channel: "studio",
    approvedSha256: design.sha256,
    by: "test",
    at: new Date().toISOString(),
  });
  const expr = store.saveAsset(
    {
      projectId: project.projectId,
      deliverableType: "expression_set",
      entityCode: "CHAR_KAVYA",
      view: "angry",
      promptVersion: "1",
      recipeId: "expression_set",
      modelId: "test",
      referenceAssetIds: [design.assetId],
      width: 64,
      height: 80,
      mimeType: "image/png",
      bytes: patternedPng(64, 80),
      inputsHash: "expr-hash",
      qcStatus: "fail",
      revision: 1,
      promptText: "expression prompt text here",
    },
    {
      assetId: "expr",
      verdict: "fail",
      answers: [],
      reviewer: "image-qc-reviewer",
      sawGenerationPrompt: false,
      createdAt: "2026-01-01T00:00:00.000Z",
    },
    "test",
  );
  const built = getQcPacketForAsset({
    store,
    project,
    asset: expr,
    expressionId: "angry",
    semanticReviewerMode: "claude_code_opus",
  });
  assert.ok(built.packet.checklist.find((c) => c.item === "character_identity")?.checkable);
  const recorded = recordIndependentQcVerdict(
    store,
    {
      project,
      assetId: expr.assetId,
      packetId: built.packet.packetId,
      checklistVersion: built.checklistVersion,
      sha256: expr.sha256,
      reviewer: "qc-reviewer",
      reviewerMode: "claude_code_opus",
      reviewerConfigurationId: "test",
      answers: [
        { item: "character_identity", answer: "pass", evidence: "Same oval face, hair, and skin tone as reference pic 0; facing camera.", confidence: 0.9 },
        { item: "requested_expression_present", answer: "pass", evidence: "Brows drawn down, lips pressed, overall angry read on target and crops.", confidence: 0.9 },
      ],
    },
    { persistAssetQc: false, allowStaleLineage: true },
  );
  assert.equal(recorded.report.verdict, "pass");
});