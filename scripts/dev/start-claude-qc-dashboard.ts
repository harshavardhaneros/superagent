import { writeFileSync } from "node:fs";
import { loadConfig } from "../../src/config.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { startClaudeQcDashboardServer } from "../../src/review/claude-qc-dashboard-server.ts";
import { TLL_TARGET_ASSETS } from "./tll-target-assets.ts";

const args = process.argv.slice(2);
const port = Number(args.find((_, i, a) => a[i - 1] === "--port") ?? "4183");
const batchId = args.find((_, i, a) => a[i - 1] === "--batch");

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const { url } = await startClaudeQcDashboardServer({
  store,
  projectId: "THE_LAST_LETTER",
  fixturePath: "fixtures/the-last-letter/project.json",
  port,
  batchId,
  assetIds: Object.values(TLL_TARGET_ASSETS),
});

const pidFile = `${config.outputRoot}/claude-qc-dashboard.pid`;
writeFileSync(pidFile, JSON.stringify({ pid: process.pid, port, url, batchId: batchId ?? null, startedAt: new Date().toISOString() }, null, 2));
console.log(JSON.stringify({ url, port, pid: process.pid, pidFile }, null, 2));