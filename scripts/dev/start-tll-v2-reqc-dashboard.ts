import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { startTllV2ReqcDashboardServer } from "../../src/review/tll-v2-reqc-dashboard-server.ts";

const args = process.argv.slice(2);
const port = Number(args.find((_, i, a) => a[i - 1] === "--port") ?? "4210");
const dryManifest = args.find((_, i, a) => a[i - 1] === "--dry-manifest")
  ?? "outputs/THE_LAST_LETTER/claude-opus-reqc/tll_v2_simple_reqc_dry_2026-12-18T06-54-47-074Z_fad687de/batch-manifest.json";
const liveBatch = args.find((_, i, a) => a[i - 1] === "--live-batch");

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const batchId = liveBatch ?? `tll_full_25_opus_reqc_v2_${new Date().toISOString().slice(0, 10)}_live`;
const batchDir = join(store.projectDir("THE_LAST_LETTER"), "claude-opus-reqc", batchId);
mkdirSync(batchDir, { recursive: true });
writeFileSync(
  join(batchDir, "dashboard-binding.json"),
  JSON.stringify({ dryManifestPath: dryManifest, liveBatchId: batchId, port, startedAt: new Date().toISOString() }, null, 2),
);

const { url } = await startTllV2ReqcDashboardServer({
  store,
  fixturePath: "fixtures/the-last-letter/project.json",
  dryManifestPath: dryManifest,
  liveBatchId: batchId,
  port,
});

const metaPath = join(config.outputRoot, "tll-v2-reqc-dashboard.meta.json");
writeFileSync(metaPath, JSON.stringify({ pid: process.pid, port, url, dryManifest, liveBatchId: batchId, metaPath }, null, 2));
console.log(JSON.stringify({ url, port, pid: process.pid, liveBatchId: batchId, dryManifest, metaPath }, null, 2));