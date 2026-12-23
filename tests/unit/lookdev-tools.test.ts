import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { patternedPng } from "../../src/image/png.ts";
import { getQcPacket } from "../../src/qc/packet.ts";
import { projectFixtureSchema, type ImageRequest, type ImageResponse } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { chooseImage, requestDesignOptions, requestExpressionsInput, requestSheet, verdictDoesNotApprove } from "../../src/tools/lookdev.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/first-light-demo/project.json", "utf8")));

function deps() {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "eros-lookdev-")));
  const provider = {
    id: "nano-banana" as const,
    modelId: "gemini-nano-banana-3",
    mock: true,
    async generate(request: ImageRequest): Promise<ImageResponse> {
      return { modelId: "gemini-nano-banana-3", mimeType: "image/png", bytes: patternedPng(), referenceAssetIds: request.references.map((item) => item.assetId) };
    },
  };
  return { store, provider, imageSize: "1K" as const };
}

test("look development tools keep selection and approval separate", async () => {
  const box = deps();
  assert.throws(() => requestExpressionsInput.parse({ project, characterCode: "" }));
  const options = await requestDesignOptions({ project, characterCode: "MIRA", hero: true }, box);
  assert.equal(options.tool, "request_design_options");
  assert.equal(options.selected, false);
  assert.equal(options.assets.length, 3);
  await assert.rejects(() => requestSheet({ project, characterCode: "MIRA", identityAssetId: options.assets[0]!.assetId }, box));
  const chosen = chooseImage(box.store, { projectId: project.projectId, assetId: options.assets[0]!.assetId, reviewer: "harsha" });
  assert.equal(chosen.approval, "approved");
  assert.notEqual(chosen.qcStatus, "pass");
  const verdict = verdictDoesNotApprove({ assetId: chosen.assetId, item: "identity_matches_reference" });
  assert.equal(verdict.approvalWritten, false);
  assert.equal(verdict.report.reviewer, "qc-reviewer");
  assert.throws(() => getQcPacket({
    checklist: [{ item: "identity_matches_reference", mustPass: true, kind: "identity" }],
    images: [{ label: "target", mimeType: "image/png", bytes: patternedPng() }],
    technicalResults: [],
    targetCriteria: [],
    generationPrompt: "This generation prompt must never reach the reviewer.",
  }));
});
