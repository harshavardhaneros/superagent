import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { labelledFaceCropsFromTarget } from "../../src/qc/face-crops.ts";
import { buildReferenceHumanReviewBundle } from "../../src/review/reference-view-human-panel.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { readFileSync } from "node:fs";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/aarav-demo/project.json", "utf8")));
const store = new FileAssetStore("outputs");
const bundle = buildReferenceHumanReviewBundle(store, project);
const outDir = join(store.projectDir(project.projectId), "reference-qc-human-review");
mkdirSync(outDir, { recursive: true });
for (const view of bundle.views) {
  const bytes = store.readBytes(store.getAsset(project.projectId, view.assetId));
  for (const crop of labelledFaceCropsFromTarget(bytes)) {
    const name = crop.label === "SCREEN-LEFT" ? "screen-left.png" : "screen-right.png";
    writeFileSync(join(outDir, `${view.assetId}-${name}`), crop.bytes);
  }
}
writeFileSync(join(outDir, "bundle.json"), JSON.stringify(bundle, null, 2));
console.log(JSON.stringify({ outDir, views: bundle.views.length }, null, 2));