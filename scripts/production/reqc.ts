/**
 * Re-run Claude Opus QC (no generation) on stored pictures of a project.
 *
 *   EROS_OUTPUT_ROOT=<root> node --experimental-strip-types scripts/production/reqc.ts --project <ID> <assetId> [<assetId> ...]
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
for (const assetId of process.argv.slice(2)) {
  const result = await runOpusImageQc({ store, project, assetId, persistAssetQc: true, skipCache: true });
  const asset = store.getAsset(project.projectId, assetId);
  console.log(JSON.stringify({ assetId, ok: result.ok, qcStatus: asset.qcStatus, workflowState: asset.workflowState, usd: result.usage.providerReportedCostUsd, blocker: result.blocker }));
}
