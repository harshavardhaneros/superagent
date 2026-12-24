/**
 * Package a project's accepted look-development pictures for video (Charith).
 *
 *   EROS_OUTPUT_ROOT=<root> node --experimental-strip-types scripts/production/handoff.ts --project <ID>
 *
 * Writes <project>/handoff/charith/ (manifest image-handoff.json, one copy per accepted picture,
 * scene-packs/SCnnn.json). Validated against packages/contracts image-handoff-v1. No paid calls.
 */
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { loadConfig } from "../../src/config.ts";
import { buildImageHandoff, writeImageHandoff } from "../../src/handoff/image-handoff.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
// --project <ID> (required); the project is read from its run snapshot.
const projectFlag = process.argv.indexOf("--project");
if (projectFlag < 0) {
  console.error("usage: --project <ID> [...]");
  process.exit(2);
}
const projectId = process.argv[projectFlag + 1]!;
process.argv.splice(projectFlag, 2);
const projectDir = store.projectDir(projectId);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync(join(projectDir, "project.snapshot.json"), "utf8")));
const built = buildImageHandoff({
  project,
  assets: store.listAssets(project.projectId),
  projectDir,
  imagePath: (asset) => join(projectDir, "assets", asset.assetId, "image.png"),
  generationModel: "gemini-nano-banana-3 (Nano Banana)",
  qcModel: "claude-opus-5-5 (qc-reviewer)",
});
const root = writeImageHandoff(projectDir, built);
const h = built.handoff;
console.log(JSON.stringify({
  folder: root,
  delivered: h.items.length,
  byKind: h.items.reduce<Record<string, number>>((acc, item) => ({ ...acc, [item.kind]: (acc[item.kind] ?? 0) + 1 }), {}),
  open: h.open_items.map((o) => o.slot),
  scenesReady: h.scenes.filter((s) => !s.missing.length).map((s) => s.scene_code),
  scenesMissing: Object.fromEntries(h.scenes.filter((s) => s.missing.length).map((s) => [s.scene_code, s.missing])),
}, null, 2));
