import type { AssetRecord, DeliverableType, ProjectFixture } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import type { ApprovedReference } from "./checklist-v2.ts";
import { frozenDesignAssetId, readDesignFreeze } from "./prj-1147-approved-designs.ts";
import { prj1147Stage1DesignApproved, usesDesignFreeze } from "./prj-1147-reference-view-validation.ts";
import { referenceQcRole } from "./reference-roles.ts";

export function referenceApprovedForQc(project: ProjectFixture | undefined, ref: AssetRecord): boolean {
  if (ref.approval.state === "approved") return true;
  if (project?.lookDevApprovalGate === "g1_only" && ref.lineage === "current" && ref.qcStatus === "pass") return true;
  return false;
}

function defaultApprovedReferences(
  store: FileAssetStore,
  projectId: string,
  asset: AssetRecord,
  project?: ProjectFixture,
): ApprovedReference[] {
  return asset.referenceAssetIds.map((id) => {
    const ref = store.getAsset(projectId, id);
    return {
      assetId: ref.assetId,
      sha256: ref.sha256,
      role: referenceQcRole(ref, asset.deliverableType),
      approved: referenceApprovedForQc(project, ref),
      lineage: ref.lineage,
      deliverableType: ref.deliverableType,
      view: ref.view,
      entityCode: ref.entityCode,
    };
  });
}

/** Studio-approved character design used as the sole identity reference for TLL Opus re-QC. */
export const TLL_CANONICAL_APPROVED_DESIGN: Record<string, string> = {
  CHAR_ARJUN: "ast_7fc24432-6ce5-405a-bea2-bdc8b6b98709",
  CHAR_KAVYA: "ast_0c19519e-2b15-4ce3-856c-702e3e5f3847",
};

export function useCanonicalDesignIdentity(): boolean {
  return process.env.EROS_QC_CANONICAL_DESIGN_IDENTITY === "1";
}

/** The project's design freeze (data). The TLL ids are only a fallback for that archived demo, which has no freeze file. */
export function canonicalDesignAssetId(entityCode: string, _projectId?: string, projectDir?: string): string | undefined {
  if (projectDir && readDesignFreeze(projectDir)) return frozenDesignAssetId(entityCode, projectDir);
  return TLL_CANONICAL_APPROVED_DESIGN[entityCode];
}

export function qcApprovedReferences(
  store: FileAssetStore,
  projectId: string,
  asset: AssetRecord,
  project?: ProjectFixture,
): ApprovedReference[] {
  if (!useCanonicalDesignIdentity()) {
    return defaultApprovedReferences(store, projectId, asset, project);
  }
  const needsCanon =
    asset.deliverableType === "expression_set" || asset.deliverableType === "character_reference_sheet";
  if (!needsCanon) {
    return defaultApprovedReferences(store, projectId, asset, project);
  }
  const canonId = canonicalDesignAssetId(asset.entityCode, projectId, store.projectDir(projectId));
  if (!canonId) {
    return defaultApprovedReferences(store, projectId, asset, project);
  }
  const ref = store.getAsset(projectId, canonId);
  if (ref.deliverableType !== "character_design") {
    return defaultApprovedReferences(store, projectId, asset, project);
  }
  return [
    {
      assetId: ref.assetId,
      sha256: ref.sha256,
      role: referenceQcRole(ref, asset.deliverableType as DeliverableType),
      approved:
        project && usesDesignFreeze(store, project) && ref.deliverableType === "character_design"
          ? prj1147Stage1DesignApproved(store, project, ref.assetId)
          : referenceApprovedForQc(project, ref),
      lineage: ref.lineage,
      deliverableType: ref.deliverableType,
      view: ref.view,
      entityCode: ref.entityCode,
    },
  ];
}