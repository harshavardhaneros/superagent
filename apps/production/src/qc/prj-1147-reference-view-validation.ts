import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { AssetRecord, ProjectFixture } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { QcPacketIdentityError } from "./qc-packet-identity-validation.ts";
import { frozenDesignAssetId, readDesignFreeze } from "./prj-1147-approved-designs.ts";

const STAGE1_BATCH_SUFFIX = "stage_character-design";

/** The design freeze governs identity QC for any project whose design stage wrote design-freeze.json. */
export function usesDesignFreeze(store: FileAssetStore, project: ProjectFixture): boolean {
  return Boolean(readDesignFreeze(store.projectDir(project.projectId)));
}

/** Stage 1 frozen design approved for identity anchor (Opus stage batch or qc pass under g1_only). Any project. */
export function prj1147Stage1DesignApproved(
  store: FileAssetStore,
  project: ProjectFixture,
  designAssetId: string,
): boolean {
  if (!usesDesignFreeze(store, project)) return false;
  const design = store.getAsset(project.projectId, designAssetId);
  if (design.deliverableType !== "character_design" || design.lineage !== "current") return false;
  const projectDir = store.projectDir(project.projectId);
  const frozen = frozenDesignAssetId(design.entityCode, projectDir);
  if (frozen !== designAssetId) return false;
  // A freeze file is written only from QC-passed designs; trust it when the design still passes.
  if (readDesignFreeze(projectDir) && design.qcStatus === "pass") return true;

  const submissionDir = join(store.projectDir(project.projectId), "qc-verdict-submissions");
  if (existsSync(submissionDir)) {
    for (const name of readdirSync(submissionDir).filter((f) => f.endsWith(".json"))) {
      const sub = JSON.parse(readFileSync(join(submissionDir, name), "utf8")) as {
        verdict?: string;
        batchId?: string;
        packetSnapshot?: { targetId?: string; asset?: { sha256?: string } };
      };
      const snap = sub.packetSnapshot;
      if (
        snap?.targetId === designAssetId
        && snap.asset?.sha256 === design.sha256
        && sub.verdict === "pass"
        && (sub.batchId?.includes(STAGE1_BATCH_SUFFIX) ?? false)
      ) {
        return true;
      }
    }
  }
  if (project.lookDevApprovalGate === "g1_only" && design.qcStatus === "pass") return true;
  return design.approval.state === "approved";
}

export function assertPrj1147ReferenceViewIdentityReference(input: {
  store: FileAssetStore;
  project: ProjectFixture;
  asset: AssetRecord;
  attachedDesignAssetId: string | undefined;
}): void {
  if (!usesDesignFreeze(input.store, input.project)) return;
  if (input.asset.deliverableType !== "character_reference_sheet") return;

  const frozenId = frozenDesignAssetId(input.asset.entityCode, input.store.projectDir(input.project.projectId));
  if (!frozenId) {
    throw new QcPacketIdentityError(
      `No Stage 1 frozen design mapping for character ${input.asset.entityCode} (${input.asset.assetId}).`,
    );
  }
  if (!prj1147Stage1DesignApproved(input.store, input.project, frozenId)) {
    throw new QcPacketIdentityError(
      `Stage 1 design ${frozenId} for ${input.asset.entityCode} is not an approved frozen identity reference.`,
    );
  }
  const frozen = input.store.getAsset(input.project.projectId, frozenId);
  if (frozen.entityCode !== input.asset.entityCode) {
    throw new QcPacketIdentityError(
      `Frozen design ${frozenId} entity ${frozen.entityCode} does not match reference view ${input.asset.entityCode}.`,
    );
  }
  if (input.attachedDesignAssetId && input.attachedDesignAssetId !== frozenId) {
    throw new QcPacketIdentityError(
      `Identity reference mismatch on ${input.asset.assetId}: metadata/reference uses ${input.attachedDesignAssetId} but Stage 1 freeze requires ${frozenId}. Fix packet before Claude QC.`,
    );
  }
}