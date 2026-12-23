import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { imageHandoffSchema } from "../../packages/contracts/src/image-handoff.ts";
import { encodeRgbPng } from "../../src/image/png.ts";
import { buildImageHandoff, writeImageHandoff } from "../../src/handoff/image-handoff.ts";

const project = JSON.parse(readFileSync("fixtures/PRJ_1147_CALL/project.json", "utf8"));

function fakeAsset(dir: string, n: number, over: Record<string, unknown>) {
  const assetId = `ast_00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  mkdirSync(join(dir, "assets", assetId), { recursive: true });
  writeFileSync(join(dir, "assets", assetId, "image.png"), encodeRgbPng(4, 4, () => [90 + n, 90, 90]));
  const verdict = over.qcStatus === "pass" ? "pass" : "fail";
  writeFileSync(join(dir, "assets", assetId, "qc.json"), JSON.stringify({ verdict, reviewer: "qc-reviewer", answers: [{ item: "x", mustPass: true, answer: verdict === "pass" ? "pass" : "fail" }] }));
  return { assetId, revision: 1, createdAt: `2026-12-22T10:00:${String(n).padStart(2, "0")}.000Z`, lineage: "current", ...over };
}

test("hand-off contract: only accepted pictures go to video; the rest are listed as open", () => {
  const dir = mkdtempSync(join(tmpdir(), "handoff-"));
  const assets = [
    fakeAsset(dir, 1, { deliverableType: "scene_key", entityCode: "SC010", qcStatus: "pass" }),
    fakeAsset(dir, 2, { deliverableType: "scene_key", entityCode: "SC003", qcStatus: "fail" }),
    fakeAsset(dir, 3, { deliverableType: "location_design", entityCode: "LOC_ANCESTRAL_HOUSE", qcStatus: "pass" }),
    // A pass from a superseded brief must never be handed off.
    fakeAsset(dir, 4, { deliverableType: "prop_reference", entityCode: "PROP_WITNESS_STATEMENT", qcStatus: "pass" }),
  ];
  writeFileSync(join(dir, "superseded-attempts.json"), JSON.stringify({ assetIds: [assets[3]!.assetId] }));
  const built = buildImageHandoff({
    project, assets: assets as never, projectDir: dir,
    imagePath: (a) => join(dir, "assets", a.assetId, "image.png"),
    generationModel: "nano-banana", qcModel: "claude-opus",
  });
  const h = imageHandoffSchema.parse(JSON.parse(JSON.stringify(built.handoff)));
  assert.deepEqual(h.items.map((i) => i.slot).sort(), ["LOC_ANCESTRAL_HOUSE", "SC010"]);
  const key = h.items.find((i) => i.slot === "SC010")!;
  assert.equal(key.asset.code, "SC010_KEY_V001");
  assert.match(key.asset.gcs_path, /^super-agent\/PRJ_1147_CALL\/scene_keys\/SC010\/[0-9a-f-]{36}\.png$/);
  assert.ok(key.colour_target, "scene keys carry their grading colour target");
  assert.ok(h.open_items.some((o) => o.slot === "SC003"));
  assert.ok(h.open_items.some((o) => o.slot === "PROP_WITNESS_STATEMENT"), "superseded pass is not current");
  const sc010 = h.scenes.find((s) => s.scene_code === "SC010")!;
  assert.equal(sc010.scene_key, "SC010_KEY_V001");
  assert.equal(sc010.location, "LOC_ANCESTRAL_HOUSE_DESIGN_V001");
  assert.equal(h.gate.state, "pending", "G1 is a person's decision in Studio");
  const root = writeImageHandoff(dir, built);
  assert.ok(readFileSync(join(root, key.asset.local_path!)).length > 0);
  assert.ok(readFileSync(join(root, "scene-packs", "SC010.json"), "utf8").includes("SC010_KEY_V001"));
});

test("hand-off contract rejects raw links and malformed asset references", () => {
  const bad = { asset_id: "not-a-uuid", code: "sc010", kind: "image", sha256: "x", bytes: 0, gcs_path: "https://example.com/a.png" };
  const result = imageHandoffSchema.shape.items.element.shape.asset.safeParse(bad);
  assert.equal(result.success, false);
});
