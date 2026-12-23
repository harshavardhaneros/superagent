import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { worldBibleQcContext } from "../../src/qc/world-bible-qc-context.ts";
import { getQcPacketForAsset } from "../../src/qc/get-qc-packet-for-asset.ts";
import { resolveTaskQcMetadata } from "../../src/qc/task-qc-registry.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { assertWorldBibleValid } from "../../src/look/world-bible.ts";
import { runCharacterDesign } from "../../src/workflows/run.ts";
import { tllWorkflowDeps } from "../helpers/tll-mocked-e2e-helpers.ts";

const BLUE_HOUR = projectFixtureSchema.parse(
  JSON.parse(readFileSync("fixtures/THE_BLUE_HOUR/project.json", "utf8")),
);

test("THE BLUE HOUR: world bible validates; mocked design gets dynamic QC packet", async () => {
  assertWorldBibleValid(BLUE_HOUR);
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "blue-hour-")));
  const deps = tllWorkflowDeps(store);
  const result = await runCharacterDesign(
    { project: BLUE_HOUR, characterCode: "CHAR_NILA", designOptionCount: 3 },
    deps,
  );
  assert.equal(result.status, "completed");
  assert.ok(result.assets.length >= 1);
  const asset = store.getAsset(BLUE_HOUR.projectId, result.assets[0]!.assetId);
  const meta = resolveTaskQcMetadata(asset.deliverableType);
  assert.equal(meta.checklistVersion, "character_design_v2_simple");
  const packet = getQcPacketForAsset({
    store,
    project: BLUE_HOUR,
    asset,
    semanticReviewerMode: "claude_code_opus",
  });
  assert.ok(packet.worldBibleQc.character?.marks);
  assert.equal(packet.worldBibleQc.stage, "character_design");
  assert.ok(packet.packet.checklist.some((c) => c.item === "character_traits_and_marks"));
  const ctx = worldBibleQcContext({ project: BLUE_HOUR, asset });
  assert.ok(JSON.stringify(ctx.character?.marks).toLowerCase().includes("crescent"));
});