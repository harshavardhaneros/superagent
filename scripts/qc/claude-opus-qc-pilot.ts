/**
 * Live Claude Opus QC pilot (max 3 assets, USD 2 budget). Requires Claude Code + auth.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { loadConfig } from "../../src/config.ts";
import { runOpusImageQc, PILOT_BUDGET_USD } from "../../src/qc/claude-code/run-opus-image-qc.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";

const PILOT_ASSETS = [
  "ast_0c19519e-2b15-4ce3-856c-702e3e5f3847",
  "ast_1f319809-cd33-4cbf-bdf0-306d2e1aa4b6",
  "ast_240b11ee-f2ad-40b7-841f-20f6bbf351c6",
];

const args = process.argv.slice(2);
const execute = args.includes("--execute");
const fixture = args.find((_, i, a) => a[i - 1] === "--fixture") ?? "fixtures/the-last-letter/project.json";

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync(fixture, "utf8")));
const batchId = `cop_${new Date().toISOString().replace(/[:.]/g, "-")}_${randomUUID().slice(0, 8)}`;
const batchDir = join(store.projectDir(project.projectId), "claude-opus-qc-pilot", batchId);

let spent = 0;

async function main() {
  const summary: Record<string, unknown> = { batchId, execute, pilotBudgetUsd: PILOT_BUDGET_USD, spentUsd: 0, results: [] as unknown[] };
  if (execute) mkdirSync(batchDir, { recursive: true });
  for (const assetId of PILOT_ASSETS) {
    if (!execute) {
      (summary.results as unknown[]).push({ assetId, dryRun: true });
      continue;
    }
    const result = await runOpusImageQc({
      store,
      project,
      assetId,
      persistAssetQc: false,
      budgetUsd: PILOT_BUDGET_USD,
      spentUsd: () => spent,
      addSpend: (usd) => { spent += usd; },
    });
    (summary.results as unknown[]).push(result);
    writeFileSync(join(batchDir, `${assetId}.json`), JSON.stringify(result, null, 2));
    if (!result.ok) break;
    if (spent >= PILOT_BUDGET_USD) break;
  }
  summary.spentUsd = spent;
  const out = execute ? join(batchDir, "batch-summary.json") : join(store.projectDir(project.projectId), "claude-opus-qc-pilot", `${batchId}-dry-run.json`);
  mkdirSync(join(store.projectDir(project.projectId), "claude-opus-qc-pilot"), { recursive: true });
  writeFileSync(out, JSON.stringify(summary, null, 2));
  console.log(JSON.stringify({ batchId, execute, out, spentUsd: spent }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});