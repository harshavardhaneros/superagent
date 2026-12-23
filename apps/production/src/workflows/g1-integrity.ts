import { copyFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { readQcEvaluation } from "../qc/enforce.ts";
import type { AssetRecord, ProjectFixture } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { lookDevHumanGate, type G1Record } from "./gates.ts";
import { summarizeLookDevPackage } from "./lookdev-package.ts";

const VIEWS_PER_CHARACTER = 4;

/** Historical reference-library snapshot (e.g. eight view ids) — preserved on disk, not production authority under g1_only. */
export function isReferenceOnlyG1Record(store: FileAssetStore, project: ProjectFixture, g1: G1Record): boolean {
  const expectedRefs = project.characters.length * VIEWS_PER_CHARACTER;
  if (g1.assetIds.length !== expectedRefs) return false;
  return g1.assetIds.every((id) => {
    try {
      return store.getAsset(project.projectId, id).deliverableType === "character_reference_sheet";
    } catch {
      return false;
    }
  });
}

/** True when g1.json authorizes downstream production (hash-stable, complete package for g1_only). */
export function g1LocksDownstreamProduction(store: FileAssetStore, project: ProjectFixture, g1?: G1Record): boolean {
  if (!g1?.locked || g1.channel !== "studio" || !g1.by || !g1.assetIds.length) return false;
  if (lookDevHumanGate(project) === "g1_only") {
    const pkg = summarizeLookDevPackage(store, project);
    if (!pkg.complete) return false;
    if (isReferenceOnlyG1Record(store, project, g1)) return false;
    const set = new Set(g1.assetIds);
    if (pkg.assetIds.length !== g1.assetIds.length) return false;
    if (!pkg.assetIds.every((id) => set.has(id))) return false;
    return g1.assetIds.every((id) => g1AssetHashBound(store, project.projectId, id));
  }
  return g1.assetIds.every((id) => g1AssetHashBound(store, project.projectId, id));
}

export function g1AssetHashBound(store: FileAssetStore, projectId: string, assetId: string): boolean {
  const asset = store.getAsset(projectId, assetId);
  if (asset.lineage !== "current") return false;
  const evaluation = readQcEvaluation(store.projectDir(projectId), assetId);
  if (evaluation) {
    return evaluation.lineage === "current" && evaluation.sha256 === asset.sha256 && evaluation.verdict === "pass";
  }
  return asset.qcStatus === "pass";
}

/** Copy reference-only g1.json once before replacing with a full look-dev lock. */
export function archiveReferenceOnlyG1IfPresent(store: FileAssetStore, projectId: string, project: ProjectFixture, existing: G1Record): void {
  if (!isReferenceOnlyG1Record(store, project, existing)) return;
  const dir = store.projectDir(projectId);
  const archivePath = join(dir, "g1.archived-reference-only.json");
  if (existsSync(archivePath)) return;
  copyFileSync(join(dir, "g1.json"), archivePath);
}
