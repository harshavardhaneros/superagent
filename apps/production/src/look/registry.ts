import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { productionEligibility, readQcEvaluation } from "../qc/enforce.ts";
import type { AssetRecord } from "../schemas.ts";
import { FileAssetStore } from "../storage/fs-store.ts";

export interface PortraitRegistryEntry {
  assetId: string;
  deliverableType: AssetRecord["deliverableType"];
  view?: string;
  qcStatus: AssetRecord["qcStatus"];
  lineage: AssetRecord["lineage"];
  approvalState: AssetRecord["approval"]["state"];
  sha256: string;
  inputsHash: string;
  semanticallySelectable: boolean;
  productionEligible: boolean;
  eligibilityReason: string;
}

function describe(store: FileAssetStore, projectId: string, asset: AssetRecord): PortraitRegistryEntry {
  const evaluation = readQcEvaluation(store.projectDir(projectId), asset.assetId);
  const eligibility = productionEligibility({ asset, evaluation, requireHumanApproval: true });
  return {
    assetId: asset.assetId,
    deliverableType: asset.deliverableType,
    view: asset.view,
    qcStatus: asset.qcStatus,
    lineage: asset.lineage,
    approvalState: asset.approval.state,
    sha256: asset.sha256,
    inputsHash: asset.inputsHash,
    semanticallySelectable: eligibility.semanticallySelectable,
    productionEligible: eligibility.productionEligible,
    eligibilityReason: eligibility.reason,
  };
}

/** Lists stored portraits with the eligibility check. It does not delete entries or present an ineligible asset as production-ready. */
export function writePortraitRegistry(store: FileAssetStore, projectId: string): string {
  const grouped: Record<string, { concepts: PortraitRegistryEntry[]; views: PortraitRegistryEntry[]; expressions: PortraitRegistryEntry[]; costumes: PortraitRegistryEntry[] }> = {};
  for (const asset of store.listAssets(projectId)) {
    const bucket = grouped[asset.entityCode] ?? { concepts: [], views: [], expressions: [], costumes: [] };
    const entry = describe(store, projectId, asset);
    if (asset.deliverableType === "character_design") bucket.concepts.push(entry);
    else if (asset.deliverableType === "character_reference_sheet" && asset.view !== "contact") bucket.views.push(entry);
    else if (asset.deliverableType === "expression_set") bucket.expressions.push(entry);
    else if (asset.deliverableType === "costume_reference") bucket.costumes.push(entry);
    grouped[asset.entityCode] = bucket;
  }
  const path = join(store.projectDir(projectId), "character_portraits_registry.json");
  writeFileSync(path, JSON.stringify({ projectId, productionReady: false, characters: grouped }, null, 2));
  return path;
}

export interface DeliverableInventoryRow {
  assetId: string;
  name: string;
  deliverableType: AssetRecord["deliverableType"];
  association: string;
  sourceReferences: string[];
  generationStatus: "stored";
  qcStatus: AssetRecord["qcStatus"];
  approval: AssetRecord["approval"]["state"];
  lineage: AssetRecord["lineage"];
  downstreamEligible: boolean;
  reason: string;
}

/** Status of stored images. It does not create images or approval records. */
export function writeDeliverableInventory(store: FileAssetStore, projectId: string): { path: string; rows: DeliverableInventoryRow[] } {
  const rows = store.listAssets(projectId).map((asset) => {
    const entry = describe(store, projectId, asset);
    return {
      assetId: asset.assetId,
      name: asset.entityCode,
      deliverableType: asset.deliverableType,
      association: asset.view ?? asset.entityCode,
      sourceReferences: asset.referenceAssetIds,
      generationStatus: "stored" as const,
      qcStatus: asset.qcStatus,
      approval: asset.approval.state,
      lineage: asset.lineage,
      downstreamEligible: entry.productionEligible,
      reason: entry.eligibilityReason,
    };
  });
  const path = join(store.projectDir(projectId), "deliverable-inventory.json");
  writeFileSync(path, JSON.stringify({ projectId, productionReady: false, rows }, null, 2));
  return { path, rows };
}
