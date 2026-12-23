export interface LineageAsset {
  assetId: string;
  referenceAssetIds: string[];
  lineage: "current" | "stale";
}

/**
 * Marks only the assets that depend on a changed upstream id.
 * The changed asset itself is left as the caller stored it. Unrelated assets stay current.
 */
export function invalidateDependents<T extends LineageAsset>(assets: T[], changedAssetIds: string[], exceptAssetIds: string[] = []): T[] {
  const except = new Set(exceptAssetIds);
  const stale = new Set(changedAssetIds);
  let grew = true;
  while (grew) {
    grew = false;
    for (const asset of assets) {
      if (stale.has(asset.assetId) || except.has(asset.assetId)) continue;
      if (asset.referenceAssetIds.some((id) => stale.has(id))) {
        stale.add(asset.assetId);
        grew = true;
      }
    }
  }
  return assets.map((asset) => (changedAssetIds.includes(asset.assetId) || except.has(asset.assetId) || !stale.has(asset.assetId) ? asset : { ...asset, lineage: "stale" as const }));
}

/** Assets that name a reference id which is not in the set. The caller marks these stale. */
export function danglingReferenceIds<T extends LineageAsset>(assets: T[]): string[] {
  const ids = new Set(assets.map((asset) => asset.assetId));
  return assets
    .filter((asset) => asset.lineage === "current" && asset.referenceAssetIds.some((id) => !ids.has(id)))
    .map((asset) => asset.assetId);
}
