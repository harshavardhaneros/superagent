/**
 * Re-run Opus QC (no new generation) on given assets after a checklist correction.
 *   EROS_OUTPUT_ROOT=outputs/fresh_grid_2026-12-22 node --experimental-strip-types scripts/production/prj-1147-fresh-grid-reqc.ts ast_... ast_...
 */
process.env.EROS_ALLOW_CLAUDE_CODE_QC = "1";
process.env.EROS_CLAUDE_AUTH = process.env.EROS_CLAUDE_AUTH ?? "login";
process.env.EROS_SEMANTIC_REVIEWER = "claude_code_opus";
process.env.EROS_QC_CANONICAL_DESIGN_IDENTITY = "1";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { runOpusImageQc } from "../../src/qc/claude-code/run-opus-image-qc.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const projectDir = store.projectDir("PRJ_1147_CALL");
const project = projectFixtureSchema.parse(JSON.parse(readFileSync(join(projectDir, "project.snapshot.json"), "utf8")));
for (const assetId of process.argv.slice(2)) {
  const result = await runOpusImageQc({ store, project, assetId, persistAssetQc: true, skipCache: true });
  const asset = store.getAsset(project.projectId, assetId);
  console.log(JSON.stringify({ assetId, ok: result.ok, qcStatus: asset.qcStatus, workflowState: asset.workflowState, usd: result.usage.providerReportedCostUsd, blocker: result.blocker }));
}
