import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { openCallBook, type ProviderCall } from "../../src/cost/ledger.ts";
import { ledgerPolicy } from "../../src/config.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";

const projectId = "PRJ_1147_CALL";
const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const projectDir = store.projectDir(projectId);
const ledger = openCallBook(config.outputRoot, projectId, ledgerPolicy(config, projectId));
const open: ProviderCall[] = [];
await ledger.quarantineUnresolved().then((c) => open.push(...c));
const book = JSON.parse(readFileSync(join(projectDir, "provider_calls.json"), "utf8")) as { calls: ProviderCall[] };
for (const call of book.calls) {
  if (!["needs_reconcile", "reserved", "submitting", "submitted"].includes(call.state)) continue;
  if (call.assetId && existsSync(join(projectDir, "assets", call.assetId, "image.png"))) {
    await ledger.reconcile(call.id, {
      state: "succeeded",
      note: "Manual reconcile: asset on disk.",
      finalUsd: call.finalCostUsd ?? call.estimatedCostUsd ?? call.reservedCostUsd,
      costStatus: "usage_calculated",
    });
    console.log("reconciled", call.id, call.workflowStep, call.targetId);
  } else if (call.state === "needs_reconcile") {
    await ledger.reconcile(call.id, {
      state: "failed_unbilled",
      note: "Manual reconcile: no asset.",
      costStatus: "no_charge",
    });
    console.log("failed_unbilled", call.id);
  }
}
console.log("done");