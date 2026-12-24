import { isShotFrame } from "./storyboard-checklist.ts";
import { expectedAspectRatioForDeliverable } from "./entity-binding.ts";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { workflowStateAfterGate1 } from "./repair-policy.ts";
import { join } from "node:path";
import type { AssetRecord, ProjectFixture } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { assessStoredImage } from "./enforce.ts";
import { getQcPacketForAsset } from "./get-qc-packet-for-asset.ts";
import { qcApprovedReferences } from "./tll-canonical-design.ts";
import { reviewIsCurrent } from "./independent.ts";
import { resolveTaskQcMetadata } from "./task-qc-registry.ts";
import { VisionReviewError } from "./vision.ts";
import { writeQcProvenance } from "./qc-evaluation-cache.ts";
import type { SemanticReviewerMode } from "./semantic-reviewer-config.ts";
import { assertSemanticAnswerExplanations } from "./semantic-answer-validation.ts";

export class QcVerdictRefusal extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QcVerdictRefusal";
  }
}

export interface RecordIndependentVerdictInput {
  project: ProjectFixture;
  assetId: string;
  packetId: string;
  checklistVersion: string;
  sha256: string;
  reviewer: string;
  reviewerMode: SemanticReviewerMode;
  reviewerConfigurationId: string;
  answers: Array<{ item: string; answer: "pass" | "fail" | "not_visible"; evidence: string; confidence: number; repair?: string }>;
  aspectRatio?: string;
  expressionId?: string;
  referenceView?: string;
  shotCode?: string;
}

/**
 * Validates and persists an independent qc-reviewer verdict (v2multi-style record_qc_verdict).
 * Requires a named reviewer; does not write human approval.
 */
export interface RecordIndependentVerdictOptions {
  /** When false, validate and append submission only; do not overwrite per-asset qc.json (pilot batches). */
  persistAssetQc?: boolean;
  /** Allow append-only verdicts on lineage=stale originals (batch re-QC); never enables production selection. */
  allowStaleLineage?: boolean;
}

export function recordIndependentQcVerdict(
  store: FileAssetStore,
  input: RecordIndependentVerdictInput,
  options: RecordIndependentVerdictOptions = {},
): { asset: AssetRecord; packetId: string; submissionId: string; report: ReturnType<typeof assessStoredImage>["report"] } {
  const persistAssetQc = options.persistAssetQc !== false;
  const allowStaleLineage = options.allowStaleLineage === true || (!persistAssetQc && process.env.EROS_QC_ALLOW_STALE_LINEAGE === "1");
  const reviewer = input.reviewer.trim();
  if (reviewer.length < 2) throw new QcVerdictRefusal("A reviewer identity is required.");
  if (input.reviewer !== "qc-reviewer" && !reviewer.includes("@") && reviewer.length < 3) {
    throw new QcVerdictRefusal("Reviewer must be qc-reviewer or a named human/agent identity.");
  }
  let asset: AssetRecord;
  try {
    asset = store.getAsset(input.project.projectId, input.assetId);
  } catch {
    throw new QcVerdictRefusal(`Asset ${input.assetId} was not found.`);
  }
  if (asset.sha256 !== input.sha256) {
    throw new QcVerdictRefusal("The asset hash changed since the packet was built. Rebuild the packet and submit again.");
  }
  const meta = resolveTaskQcMetadata(asset.deliverableType);
  if (meta.checklistVersion !== input.checklistVersion) {
    throw new QcVerdictRefusal(`Checklist version mismatch: expected ${meta.checklistVersion}, got ${input.checklistVersion}.`);
  }
  const built = getQcPacketForAsset({
    store,
    project: input.project,
    asset,
    aspectRatio: input.aspectRatio,
    expressionId: input.expressionId,
    referenceView: input.referenceView,
    shotCode: input.shotCode,
    semanticReviewerMode: input.reviewerMode,
  });
  if (!reviewIsCurrent(input.packetId, built.packet)) {
    throw new QcVerdictRefusal(`Stale packet_id: server now has ${built.packet.packetId}.`);
  }
  assertSemanticAnswerExplanations(input.answers, built.checklist);
  built.packet.semanticAvailable = true;
  built.packet.semanticStatus = "available";
  // Same facts the packet used (get-qc-packet-for-asset): the frame's shot, and the scene key's colour.
  const references = qcApprovedReferences(store, input.project.projectId, asset, input.project);
  const sceneRef = references.find((reference) => reference.role === "scene_key" && reference.approved && reference.lineage === "current");
  const assessed = assessStoredImage({
    asset,
    bytes: store.readBytes(asset),
    project: input.project,
    aspectRatio: input.aspectRatio ?? expectedAspectRatioForDeliverable(asset.deliverableType),
    shotCode: input.shotCode ?? (isShotFrame(asset.deliverableType) ? asset.entityCode : undefined),
    expressionId: input.expressionId ?? asset.view,
    referenceView: input.referenceView,
    references,
    sceneKeyBytes: sceneRef ? store.readBytes(store.getAsset(input.project.projectId, sceneRef.assetId)) : undefined,
    generationPrompt: readFileSync(join(store.projectDir(input.project.projectId), "assets", asset.assetId, "prompt.txt"), "utf8"),
    semanticAnswers: input.answers,
    semanticRuntimeReady: true,
    allowStaleLineage,
    semanticReviewerMode: input.reviewerMode === "paid_agent"
      ? "paid_gemini"
      : input.reviewerMode === "claude_code_opus"
        ? "claude_code_opus"
        : "local_cpu",
  });
  const submissionId = `qcsub_${Date.now()}_${asset.assetId.slice(0, 8)}`;
  // g1_only: after Gate 1 an uncertain answer is a fail to repair, never a hand-off to a person.
  assessed.report = workflowStateAfterGate1(input.project, asset.deliverableType, assessed.report);
  const submissionDir = join(store.projectDir(input.project.projectId), "qc-verdict-submissions");
  mkdirSync(submissionDir, { recursive: true });
  const batchId = (process.env.EROS_QC_LIVE_BATCH_ID ?? "").trim() || undefined;
  const submission = {
    submissionId,
    recordedAt: new Date().toISOString(),
    packetId: built.packet.packetId,
    checklistVersion: input.checklistVersion,
    reviewer: input.reviewer,
    reviewerMode: input.reviewerMode,
    answers: input.answers,
    packetSnapshot: built.packet,
    verdict: assessed.report.verdict,
    workflowState: assessed.report.workflowState,
  ...(batchId ? { batchId } : {}),
  };
  writeFileSync(join(submissionDir, `${submissionId}.json`), JSON.stringify(submission, null, 2));
  try {
    if (!persistAssetQc) {
      return { asset, packetId: built.packet.packetId, submissionId, report: assessed.report };
    }
    const updated = store.writeIndependentQc(input.project.projectId, asset.assetId, assessed.report, assessed.evaluation);
    writeQcProvenance(store.projectDir(input.project.projectId), asset.assetId, {
      reviewerConfigurationId: input.reviewerConfigurationId,
      checklistVersion: input.checklistVersion,
      reviewerMode: input.reviewerMode === "paid_agent"
        ? "paid_gemini"
        : input.reviewerMode === "claude_code_opus"
          ? "claude_code_opus"
          : input.reviewerMode === "local_qwen"
            ? "local_cpu"
            : "defer_to_agent",
      reviewerModel: input.reviewerMode === "local_qwen"
        ? "Qwen3-VL-8B-Instruct-CPU"
        : input.reviewerMode === "paid_agent"
          ? "paid"
          : input.reviewerMode === "claude_code_opus"
            ? process.env.EROS_CLAUDE_QC_MODEL ?? "claude-opus-5-5"
            : undefined,
      evaluatedAt: new Date().toISOString(),
      packetId: assessed.evaluation.packetId,
    });
    return { asset: updated, packetId: built.packet.packetId, submissionId, report: assessed.report };
  } catch (error) {
    if (error instanceof VisionReviewError) throw new QcVerdictRefusal(error.message);
    throw error;
  }
}