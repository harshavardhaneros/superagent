import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { AssetRecord } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { failedItemsFromReport } from "./repair-ladder.ts";
import { initRepairLadder, readRepairLadder, repairSlotKey, writeRepairLadder, type RepairLadderRecord } from "./repair-ladder-store.ts";
import { STILL_IMAGE_REPAIR_POLICY } from "./repair-policy.ts";
import type { QcReport } from "../schemas.ts";

/** Attach an existing failed reference view to the repair ladder without rewriting QC. */
export function ensureRepairLadderForSlot(
  store: FileAssetStore,
  projectId: string,
  characterCode: string,
  view: string,
): RepairLadderRecord {
  const projectDir = store.projectDir(projectId);
  const slotKey = repairSlotKey(characterCode, view, "character_reference_sheet");
  const existing = readRepairLadder(projectDir, slotKey);
  if (existing?.entries.length) return existing;
  const ladder = initRepairLadder({
    projectId,
    projectDir,
    characterCode,
    view,
    maxAttempts: STILL_IMAGE_REPAIR_POLICY.maxAttempts,
    patchSupported: STILL_IMAGE_REPAIR_POLICY.targetedPatchSupported,
    patchUnsupportedReason: STILL_IMAGE_REPAIR_POLICY.targetedPatchReason,
  });
  const asset = store.listAssets(projectId).find((item) =>
    item.deliverableType === "character_reference_sheet"
    && item.entityCode === characterCode
    && item.view === view
    && item.lineage === "current",
  );
  if (!asset || asset.qcStatus === "pass") return ladder;
  const qcPath = join(projectDir, "assets", asset.assetId, "qc.json");
  if (!existsSync(qcPath)) return ladder;
  const report = JSON.parse(readFileSync(qcPath, "utf8")) as QcReport;
  const fail = failedItemsFromReport(report);
  return writeRepairLadder(projectDir, {
    ...ladder,
    completedAttempts: 1,
    phase: "repair_eligible",
    entries: [{
      attemptNo: 1,
      assetId: asset.assetId,
      sha256: asset.sha256,
      repairAction: "initial",
      qcVerdict: report.verdict === "pass" || report.verdict === "fix" || report.verdict === "fail" ? report.verdict : "fail",
      failedItemIds: fail.ids,
      failedEvidence: fail.evidence,
      providerCallId: asset.providerCallId,
      at: asset.createdAt,
    }],
  });
}