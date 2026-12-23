import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { fitInsideReviewPicture } from "../../src/image/review-picture.ts";
import { loadTllGalleryData } from "../../src/review/tll-qc-gallery-data.ts";
import { renderTllQcGalleryHtml } from "../../src/review/tll-qc-gallery-page.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";

const args = process.argv.slice(2);
const batchId = args.find((_, i, a) => a[i - 1] === "--batch") ?? null;
const outDir = args.find((_, i, a) => a[i - 1] === "--out") ?? "dist/tll-qc-gallery";

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const assetsDir = join(outDir, "assets");
mkdirSync(assetsDir, { recursive: true });

let resolvedBatch = batchId;
if (!resolvedBatch) {
  const dir = join(store.projectDir(project.projectId), "claude-opus-reqc");
  const dirs = existsSync(dir) ? readdirSync(dir).filter((d) => d.startsWith("tll_full_")).sort().reverse() : [];
  resolvedBatch = dirs[0] ?? batchId;
}

const raw = loadTllGalleryData({ store, project, batchId: resolvedBatch });
const payload = {
  ...raw,
  sections: raw.sections.map((sec) => ({
    ...sec,
    items: sec.items.map((item) => {
      const asset = store.getAsset(project.projectId, item.assetId);
      const srcDir = join(store.projectDir(project.projectId), "assets", item.assetId);
      const src = existsSync(join(srcDir, "image.png")) ? join(srcDir, "image.png") : join(srcDir, "image.jpg");
      const thumb = fitInsideReviewPicture(readFileSync(src), 320, "jpeg");
      const rel = `assets/${item.assetId}.jpg`;
      writeFileSync(join(outDir, rel), thumb.bytes);
      return { ...item, thumbUrl: rel };
    }),
  })),
};

writeFileSync(join(outDir, "index.html"), renderTllQcGalleryHtml(payload));
writeFileSync(join(outDir, "data.json"), JSON.stringify(payload, null, 2));
console.log(JSON.stringify({ outDir, batchId: resolvedBatch, summary: payload.summary }, null, 2));