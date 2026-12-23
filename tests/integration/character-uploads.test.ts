import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { patternedPng } from "../../src/image/png.ts";
import { MockNanoBanana } from "../../src/providers/nano-banana.ts";
import { pixelMarkInspector } from "../../src/qc/review.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { buildImageChecklist } from "../../src/qc/checklist-v2.ts";
import { referenceQcRole } from "../../src/qc/reference-roles.ts";
import { referenceApprovedForQc } from "../../src/qc/tll-canonical-design.ts";
import { designCandidateCount } from "../../src/look/design-selection.ts";
import { runCharacterFromUploads, uploadBlocker } from "../../src/workflows/uploads.ts";

const base = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/first-light-demo/project.json", "utf8")));

function setup(withConsent: boolean) {
  const dir = mkdtempSync(join(tmpdir(), "eros-upload-"));
  writeFileSync(join(dir, "front.png"), patternedPng(96, 128, 7));
  writeFileSync(join(dir, "side.png"), patternedPng(96, 128, 9));
  const project = projectFixtureSchema.parse({
    ...base,
    characters: base.characters.map((c) => (c.code === "MIRA"
      ? { ...c, uploads: [{ path: "side.png", view: "profile" }, { path: "front.png", view: "front" }], ...(withConsent ? { uploadConsent: { grantedBy: "Mira's actor", grantedAt: "2026-12-23" } } : {}) }
      : c)),
  });
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "eros-upload-store-")));
  const provider = new MockNanoBanana("gemini-nano-banana-3");
  return { dir, project, deps: { store, provider, imageSize: "1K" as const, visualInspector: pixelMarkInspector } };
}

test("uploads without consent are refused and nothing is generated or stored", async () => {
  const { dir, project, deps } = setup(false);
  const mira = project.characters.find((c) => c.code === "MIRA")!;
  assert.match(uploadBlocker(mira, dir)!, /no recorded consent/);
  const result = await runCharacterFromUploads({ project, characterCode: "MIRA", baseDir: dir }, deps);
  assert.equal(result.status, "blocked");
  assert.equal(deps.provider.calls.length, 0);
  assert.equal(deps.store.listAssets(project.projectId).length, 0);
});

test("consented uploads are stored once, sent front-first, and the design is QC'd against them", async () => {
  const { dir, project, deps } = setup(true);
  const mira = project.characters.find((c) => c.code === "MIRA")!;
  assert.equal(designCandidateCount(project, mira), 1, "an uploaded actor is not re-designed");
  const result = await runCharacterFromUploads({ project, characterCode: "MIRA", baseDir: dir }, deps);
  const uploads = deps.store.listAssets(project.projectId).filter((a) => a.deliverableType === "user_upload");
  assert.equal(uploads.length, 2);
  for (const upload of uploads) {
    assert.equal(upload.approval.state, "approved");
    assert.equal(upload.modelId, "user_upload");
  }
  assert.equal(deps.provider.calls.length >= 1, true);
  const request = deps.provider.calls[0]!;
  assert.match(request.prompt, /real person who plays Mira/);
  assert.equal(request.references.length, 2);
  assert.deepEqual(request.references.map((r) => r.role), ["user_upload", "user_upload"]);
  const design = result.assets.find((a) => a.deliverableType === "character_design")!;
  assert.equal(design.designOptionId, "upload");
  const front = uploads.find((u) => u.view === "front")!;
  assert.equal(design.referenceAssetIds[0], front.assetId, "front photo is Image 1");

  // Ingest is idempotent: running again does not duplicate the photos.
  await runCharacterFromUploads({ project, characterCode: "MIRA", baseDir: dir }, deps);
  assert.equal(deps.store.listAssets(project.projectId).filter((a) => a.deliverableType === "user_upload").length, 2);

  const refs = design.referenceAssetIds.map((id) => {
    const a = deps.store.getAsset(project.projectId, id);
    return { assetId: a.assetId, sha256: a.sha256, role: referenceQcRole(a, "character_design"), approved: referenceApprovedForQc(project, a), lineage: a.lineage, deliverableType: a.deliverableType, view: a.view, entityCode: a.entityCode };
  });
  const row = buildImageChecklist({ deliverableType: "character_design", project, entityCode: "MIRA", references: refs }).find((c) => c.item === "identity_matches_upload")!;
  assert.equal(row.mustPass, true);
  assert.deepEqual([...row.referenceAssetIds].sort(), uploads.map((u) => u.assetId).sort());
});
