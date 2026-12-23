/**
 * Export static Claude QC dashboard (latest smoke/reqc batch) for Cloudflare Pages.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { labelledFaceCropsFromTarget } from "../../src/qc/face-crops.ts";
import { loadClaudeQcDashboardData, type ClaudeQcDashboardPayload } from "../../src/review/claude-qc-dashboard-data.ts";
import { renderClaudeQcDashboardHtml } from "../../src/review/claude-qc-dashboard-page.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { TLL_TARGET_ASSETS } from "./tll-target-assets.ts";

const args = process.argv.slice(2);
const batchId = args.find((_, i, a) => a[i - 1] === "--batch")
  ?? "tll_smoke_reqc_2026-12-17T11-14-55-948Z_46cb7c80";
const outDir = args.find((_, i, a) => a[i - 1] === "--out") ?? "dist/claude-qc-cloudflare";

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const projectId = project.projectId;
const assetDir = join(outDir, "assets");
mkdirSync(assetDir, { recursive: true });

function assetImagePath(projectId: string, assetId: string): string {
  const dir = join(store.projectDir(projectId), "assets", assetId);
  if (existsSync(join(dir, "image.png"))) return join(dir, "image.png");
  return join(dir, "image.jpg");
}

function exportAssetImage(assetId: string): string {
  const src = assetImagePath(projectId, assetId);
  const ext = src.endsWith(".png") ? "png" : "jpg";
  const rel = `assets/${assetId}.${ext}`;
  cpSync(src, join(outDir, rel));
  return rel;
}

const raw = loadClaudeQcDashboardData({
  store,
  project,
  batchId,
  assetIds: Object.values(TLL_TARGET_ASSETS),
});

const rows = raw.rows.map((row) => {
  const targetImageUrl = exportAssetImage(row.assetId);
  const referenceImageUrls = row.referenceImageUrls.map((r) => ({
    ...r,
    url: exportAssetImage(r.assetId),
  }));
  const asset = store.getAsset(projectId, row.assetId);
  const faceCropUrls: typeof row.faceCropUrls = [];
  try {
    const crops = labelledFaceCropsFromTarget(store.readBytes(asset));
    for (const crop of crops) {
      const name = crop.label === "SCREEN-LEFT" ? "screen-left" : "screen-right";
      const rel = `assets/${row.assetId}-crop-${name}.png`;
      writeFileSync(join(outDir, rel), crop.bytes);
      faceCropUrls.push({ label: crop.label, url: rel });
    }
  } catch {
    // none
  }
  return { ...row, targetImageUrl, referenceImageUrls, faceCropUrls };
});

const payload: ClaudeQcDashboardPayload = {
  ...raw,
  build: `${raw.build}-cloudflare`,
  batchId,
  rows,
};

writeFileSync(join(outDir, "index.html"), renderClaudeQcDashboardHtml(payload));
writeFileSync(join(outDir, "data.json"), JSON.stringify(payload, null, 2));
writeFileSync(join(outDir, "_headers"), "/*\n  X-Frame-Options: DENY\n  Referrer-Policy: no-referrer\n");

console.log(JSON.stringify({ outDir, batchId, files: ["index.html", "data.json", "assets/*"] }, null, 2));