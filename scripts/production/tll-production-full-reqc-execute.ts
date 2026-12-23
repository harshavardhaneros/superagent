/**
 * Production full 25-image Opus re-QC (append-only batch).
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";

import { PRODUCTION_EXECUTION_ID, PRODUCTION_REQC_BATCH } from "./tll-production-constants.ts";

const dryManifest =
  "outputs/THE_LAST_LETTER/claude-opus-reqc/tll_full_25_opus_reqc_v2_2026-12-18/batch-manifest.json";

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const execDir = join(store.projectDir("THE_LAST_LETTER"), "production-executions", PRODUCTION_EXECUTION_ID);
mkdirSync(execDir, { recursive: true });

writeFileSync(
  join(execDir, "dashboard-config.json"),
  JSON.stringify(
    {
      productionExecutionId: PRODUCTION_EXECUTION_ID,
      historicalLiveBatchId: "tll_full_25_opus_reqc_v2_2026-12-18_live",
      productionReqcBatchId: PRODUCTION_REQC_BATCH,
      dryManifestPath: dryManifest,
      scarRepairChildId: "ast_f4a114d0-44f3-4fc5-92c9-a0860b8ef588",
      startedAt: new Date().toISOString(),
    },
    null,
    2,
  ),
);

const r = spawnSync(
  "npx",
  ["tsx", "scripts/batch/tll-full-25-opus-reqc-execute.ts", "--dry-manifest", dryManifest, "--live-batch", PRODUCTION_REQC_BATCH],
  { stdio: "inherit", env: { ...process.env, EROS_QC_CANONICAL_DESIGN_IDENTITY: "1" }, cwd: process.cwd() },
);

process.exit(r.status ?? 1);