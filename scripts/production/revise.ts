/**
 * Revise an accepted picture: the next run edits it (keep everything, change only what is written) instead of
 * drawing the slot again from text. For a set that must stay the same set: a wrong object in an accepted location
 * design or scene key, found after frames were already drawn in it.
 *
 *   EROS_OUTPUT_ROOT=<root> EROS_AGENT=<agent> node --experimental-strip-types scripts/production/revise.ts \
 *     --project <ID> --asset <accepted assetId> --change "<what the picture must show instead>" --reason "<why>"
 *
 * It supersedes the old picture (so the stage draws the slot again) and records the request in revisions.json.
 * Then run the slot's stage with --only. The request is done when a revision passes QC.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { requestRevision } from "../../src/workflows/run.ts";

function flag(name: string): string | undefined {
  const at = process.argv.indexOf(`--${name}`);
  return at >= 0 ? process.argv[at + 1] : undefined;
}
const projectId = flag("project");
const assetId = flag("asset");
const change = flag("change");
const reason = flag("reason");
if (!projectId || !assetId || !change || change.length < 20 || !reason) {
  console.error("usage: --project <ID> --asset <assetId> --change \"<what must change, 20+ chars>\" --reason \"<why>\"");
  process.exit(2);
}
const store = new FileAssetStore(loadConfig().outputRoot);
const asset = store.getAsset(projectId, assetId);
if (asset.qcStatus !== "pass") {
  console.error(`${assetId} is not an accepted picture (QC ${asset.qcStatus}); a failed attempt is repaired by the normal run.`);
  process.exit(2);
}
const deps = { store } as never;
requestRevision(deps, projectId, { deliverableType: asset.deliverableType, entityCode: asset.entityCode, view: asset.view }, { assetId, change, reason });
const supersededPath = join(store.projectDir(projectId), "superseded-attempts.json");
const superseded = existsSync(supersededPath)
  ? JSON.parse(readFileSync(supersededPath, "utf8")) as { assetIds: string[]; notes?: Record<string, string> }
  : { assetIds: [] };
if (!superseded.assetIds.includes(assetId)) superseded.assetIds.push(assetId);
superseded.notes = { ...(superseded.notes ?? {}), [assetId]: `revised by ${process.env.EROS_AGENT ?? "unknown agent"}: ${reason}` };
writeFileSync(supersededPath, `${JSON.stringify(superseded, null, 2)}\n`);
console.log(`Revision requested for ${asset.deliverableType} ${asset.entityCode}${asset.view ? ` (${asset.view})` : ""}: the next run edits ${assetId}. Run its stage with --only ${asset.entityCode}.`);
