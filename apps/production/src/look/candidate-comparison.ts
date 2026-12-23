import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { productionEligibility, readQcEvaluation } from "../qc/enforce.ts";
import type { ProjectFixture } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { compareDesignCandidates, type CandidateComparison } from "./compare.ts";

/** Rebuild ranking from current asset QC and prompts. Does not rewrite per-asset qc.json. */
export function refreshCandidateComparison(store: FileAssetStore, project: ProjectFixture): CandidateComparison {
  const projectId = project.projectId;
  const character = project.characters[0];
  const rows = store
    .listAssets(projectId)
    .filter((asset) => asset.deliverableType === "character_design" && asset.lineage === "current")
    .map((asset) => {
      const promptPath = join(store.projectDir(projectId), "assets", asset.assetId, "prompt.txt");
      const prompt = existsSync(promptPath) ? readFileSync(promptPath, "utf8") : "";
      const eligibility = productionEligibility({
        asset,
        evaluation: readQcEvaluation(store.projectDir(projectId), asset.assetId),
        requireHumanApproval: false,
      });
      return {
        assetId: asset.assetId,
        designOptionId: asset.designOptionId ?? "",
        prompt,
        width: asset.width,
        height: asset.height,
        qcStatus: asset.qcStatus,
        productionEligible: eligibility.productionEligible,
      };
    });
  const comparison = compareDesignCandidates(rows, character);
  writeFileSync(join(store.projectDir(projectId), "candidate-comparison.json"), JSON.stringify(comparison, null, 2));
  return comparison;
}