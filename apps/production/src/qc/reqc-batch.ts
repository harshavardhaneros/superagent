import { usesDesignFreeze } from "./prj-1147-reference-view-validation.ts";
import { createHash } from "node:crypto";
import { expectedAspectRatioForDeliverable } from "./entity-binding.ts";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { AssetRecord, ProjectFixture } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { buildGetQcPacketPayload } from "../mcp/eros-qc-mcp.ts";
import { getQcPacketForAsset } from "./get-qc-packet-for-asset.ts";
import { fitInsideReviewPicture, maxPxForQcPicture } from "../image/review-picture.ts";
import { measureImage } from "./review.ts";
import { probeStillImage } from "./media-probe.ts";
import { resolveTaskQcMetadata } from "./task-qc-registry.ts";
import { reviewerHostStatus } from "./reviewer-host.ts";
import { requestedOpusModel } from "./claude-code/opus-model.ts";
import { technicalChecks } from "./technical-v2.ts";
import { qcApprovedReferences } from "./tll-canonical-design.ts";
import { frozenDesignAssetId } from "./prj-1147-approved-designs.ts";
import { prj1147Stage1DesignApproved } from "./prj-1147-reference-view-validation.ts";

export type ReQcEvaluationStatus =
  | "ready"
  | "blocked_missing_image"
  | "blocked_missing_reference"
  | "blocked_invalid_checklist"
  | "blocked_technical_failure"
  | "blocked_runtime"
  | "pending_budget_authorization"
  | "reviewed";

export interface ReQcEvaluationPrep {
  evaluationId: string;
  projectId: string;
  assetId: string;
  assetType: string;
  stage: string;
  checklistId: string;
  checklistVersion: string;
  targetSha256: string;
  referenceAssetIds: string[];
  referenceSha256: Record<string, string>;
  packetId: string;
  pictureDelivery: Array<{ picture_index: number; label: string; role: string; max_edge_px: number; mime_type: string; byte_length: number }>;
  technicalHardFailures: string[];
  priorQcVerdict: string | null;
  priorSubmissionIds: string[];
  status: ReQcEvaluationStatus;
  statusReason: string;
  expectedReviewerModel: string;
  expectedRuntime: "claude_code";
  estimatedCostUsd: null;
}

function isImageAsset(asset: AssetRecord): boolean {
  return asset.mimeType.startsWith("image/") && asset.lineage === "current";
}

function technicalFailures(asset: AssetRecord, bytes: Buffer): string[] {
  const measured = measureImage(bytes, asset.mimeType);
  const aspectRatio = expectedAspectRatioForDeliverable(asset.deliverableType);
  const technical = technicalChecks({ measured, aspectRatio, sceneMean: null });
  return technical.filter((row) => row.result === "fail").map((row) => row.item);
}

export function prepareReQcEvaluation(input: {
  store: FileAssetStore;
  project: ProjectFixture;
  asset: AssetRecord;
  reviewerModel?: string;
  claudeRuntimeReady: boolean;
  budgetAuthorized: boolean;
  priorSubmissionIds?: string[];
}): ReQcEvaluationPrep {
  const meta = resolveTaskQcMetadata(input.asset.deliverableType);
  const evaluationId = `reqc_${input.asset.assetId.slice(4, 12)}_${input.asset.sha256.slice(0, 8)}`;
  const references = input.asset.referenceAssetIds;
  const referenceSha256: Record<string, string> = {};
  for (const id of references) {
    try {
      const ref = input.store.getAsset(input.project.projectId, id);
      referenceSha256[id] = ref.sha256;
    } catch {
      // missing below
    }
  }
  const base: ReQcEvaluationPrep = {
    evaluationId,
    projectId: input.project.projectId,
    assetId: input.asset.assetId,
    assetType: input.asset.deliverableType,
    stage: input.asset.view ?? input.asset.deliverableType,
    checklistId: meta.taskType,
    checklistVersion: meta.checklistVersion,
    targetSha256: input.asset.sha256,
    referenceAssetIds: references,
    referenceSha256,
    packetId: "",
    pictureDelivery: [],
    technicalHardFailures: [],
    priorQcVerdict: input.asset.qcStatus ?? null,
    priorSubmissionIds: input.priorSubmissionIds ?? [],
    status: "ready",
    statusReason: "",
    expectedReviewerModel: input.reviewerModel ?? requestedOpusModel(process.env),
    expectedRuntime: "claude_code",
    estimatedCostUsd: null,
  };

  if (!input.budgetAuthorized) {
    return { ...base, status: "pending_budget_authorization", statusReason: "Live Claude Opus QC requires explicit budget authorization." };
  }
  if (!input.claudeRuntimeReady) {
    return { ...base, status: "blocked_runtime", statusReason: "Claude Code Opus reviewer is not ready on this host." };
  }

  let bytes: Buffer;
  try {
    bytes = input.store.readBytes(input.asset);
  } catch {
    return { ...base, status: "blocked_missing_image", statusReason: "Image bytes are missing on disk." };
  }
  const probe = probeStillImage(bytes, input.asset.mimeType);
  if (!probe.readable) {
    return { ...base, status: "blocked_missing_image", statusReason: probe.evidence };
  }

  const needsRef =
    input.asset.deliverableType === "expression_set"
    || input.asset.deliverableType === "character_reference_sheet"
    || input.asset.deliverableType === "costume_reference"
    || input.asset.deliverableType === "costume_edit";
  const approvedRefs = qcApprovedReferences(input.store, input.project.projectId, input.asset, input.project);
  const hasApprovedIdentityRef = approvedRefs.some(
    (ref) => ref.approved && ref.deliverableType === "character_design",
  );
  if (needsRef && references.length === 0 && !hasApprovedIdentityRef) {
    return { ...base, status: "blocked_missing_reference", statusReason: "Asset type requires reference assets but none are attached." };
  }
  if (
    usesDesignFreeze(input.store, input.project)
    && input.asset.deliverableType === "character_reference_sheet"
    && input.asset.entityCode
  ) {
    const frozenId = frozenDesignAssetId(input.asset.entityCode, input.store.projectDir(input.project.projectId));
    const identity = approvedRefs.find((ref) => ref.deliverableType === "character_design");
    if (!frozenId) {
      return {
        ...base,
        status: "blocked_missing_reference",
        statusReason: `No Stage 1 frozen design mapping for ${input.asset.entityCode}.`,
      };
    }
    if (identity?.assetId !== frozenId) {
      return {
        ...base,
        status: "blocked_missing_reference",
        statusReason: `Identity reference must be frozen Stage 1 design ${frozenId}, not ${identity?.assetId ?? "none"}.`,
      };
    }
    if (!prj1147Stage1DesignApproved(input.store, input.project, frozenId)) {
      return {
        ...base,
        status: "blocked_missing_reference",
        statusReason: `Stage 1 design ${frozenId} is not an approved frozen identity reference.`,
      };
    }
  }
  for (const ref of approvedRefs) {
    if (ref.deliverableType === "character_design" && input.asset.entityCode) {
      try {
        const design = input.store.getAsset(input.project.projectId, ref.assetId);
        if (design.entityCode !== input.asset.entityCode) {
          return {
            ...base,
            status: "blocked_invalid_checklist",
            statusReason: `Identity reference ${ref.assetId} is for ${design.entityCode}, not ${input.asset.entityCode}.`,
          };
        }
      } catch {
        return { ...base, status: "blocked_missing_reference", statusReason: `Identity reference ${ref.assetId} is missing on disk.` };
      }
    }
  }
  for (const id of references) {
    if (!referenceSha256[id]) {
      return { ...base, status: "blocked_missing_reference", statusReason: `Reference ${id} is missing on disk.` };
    }
  }

  const hard = technicalFailures(input.asset, bytes);
  if (hard.length) {
    return { ...base, technicalHardFailures: hard, status: "blocked_technical_failure", statusReason: `Technical hard failures: ${hard.join(", ")}.` };
  }

  let built;
  try {
    built = getQcPacketForAsset({
      store: input.store,
      project: input.project,
      asset: input.asset,
      semanticReviewerMode: "defer_to_agent",
      referenceView: input.asset.deliverableType === "character_reference_sheet" ? input.asset.view : undefined,
      expressionId: input.asset.deliverableType === "expression_set" ? input.asset.view : undefined,
    });
  } catch (error) {
    return {
      ...base,
      status: "blocked_invalid_checklist",
      statusReason: error instanceof Error ? error.message : String(error),
    };
  }

  const semanticCheckable = built.checklist.filter((row) => row.checkable && row.kind !== "technical");
  if (semanticCheckable.length === 0) {
    return { ...base, status: "blocked_invalid_checklist", statusReason: "No semantic checkable items for this asset." };
  }

  const ctx = {
    store: input.store,
    project: input.project,
    reviewerMode: "claude_code_opus" as const,
    reviewerConfigurationId: `claude_code_opus:${base.expectedReviewerModel}`,
    resolvedModel: base.expectedReviewerModel,
    persistAssetQc: false,
    answerDrafts: new Map(),
    packetImagesByTarget: new Map(),
  };
  const payload = buildGetQcPacketPayload(ctx, {
    project_id: input.project.projectId,
    level: "image_asset",
    target_id: input.asset.assetId,
  });
  const pictureDelivery = built.images.map((img, picture_index) => {
    const maxPx = maxPxForQcPicture(img.role, img.label);
    const copy = fitInsideReviewPicture(img.bytes, maxPx, "jpeg");
    return {
      picture_index,
      label: img.label,
      role: img.role,
      max_edge_px: copy.maxEdgePx,
      mime_type: copy.mimeType,
      byte_length: copy.bytes.length,
    };
  });

  if (JSON.stringify(payload).length > 600_000) {
    return { ...base, packetId: built.packet.packetId, pictureDelivery, status: "blocked_runtime", statusReason: "Packet metadata exceeds inline tool budget." };
  }

  return {
    ...base,
    packetId: built.packet.packetId,
    pictureDelivery,
    status: "ready",
    statusReason: "Dry-run packet, images, and checklist validated.",
  };
}

export function listEligibleImageAssets(store: FileAssetStore, projectId: string): AssetRecord[] {
  return store.listAssets(projectId).filter(isImageAsset);
}

export function sha256File(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

export function historicalIntegritySnapshot(projectDir: string): {
  qcJson: Record<string, string>;
  submissions: Record<string, string>;
  g1: string | null;
  providerCalls: string | null;
  manifest: string | null;
} {
  const qcJson: Record<string, string> = {};
  const assetsDir = join(projectDir, "assets");
  const manifestPath = join(projectDir, "manifest.json");
  if (existsSync(assetsDir) && existsSync(manifestPath)) {
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { assets?: Array<{ assetId: string }> };
    for (const assetId of manifest.assets?.map((a) => a.assetId) ?? []) {
      const qcPath = join(assetsDir, assetId, "qc.json");
      if (existsSync(qcPath)) qcJson[assetId] = sha256File(qcPath);
    }
  }
  const submissions: Record<string, string> = {};
  const subDir = join(projectDir, "qc-verdict-submissions");
  if (existsSync(subDir)) {
    for (const name of readdirSync(subDir).filter((f) => f.endsWith(".json"))) {
      submissions[name] = sha256File(join(subDir, name));
    }
  }
  const g1Path = join(projectDir, "g1.json");
  const callsPath = join(projectDir, "provider_calls.json");
  return {
    qcJson,
    submissions,
    g1: existsSync(g1Path) ? sha256File(g1Path) : null,
    providerCalls: existsSync(callsPath) ? sha256File(callsPath) : null,
    manifest: existsSync(manifestPath) ? sha256File(manifestPath) : null,
  };
}

export function claudeOpusDryRuntime(): { ready: boolean; model: string; reason?: string } {
  const host = reviewerHostStatus({ ...process.env, EROS_ALLOW_CLAUDE_CODE_QC: "1" });
  if (host.state !== "claude_code_opus_ready") {
    return { ready: false, model: "", reason: host.state === "reviewer_unavailable" ? host.reason : "unavailable" };
  }
  return { ready: true, model: host.model };
}