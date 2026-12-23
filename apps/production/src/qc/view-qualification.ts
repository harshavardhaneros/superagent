import type { ProjectFixture, QcReport } from "../schemas.ts";
import { buildImageChecklist, type IndependentChecklistItem } from "./checklist-v2.ts";
import { readQcEvaluation, type QcEvaluationRecord } from "./enforce.ts";
import type { AssetRecord } from "../schemas.ts";
import { readEffectiveQcReport } from "./authoritative-qc.ts";
import { readCreativeAcceptance, type CreativeAcceptanceRecord } from "../review/creative-acceptance.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { humanVerificationPendingForAsset } from "../review/identity-mark-verification.ts";
import { isAaravReferenceSheet as isAaravReferenceAsset } from "../review/aarav-reference-display.ts";

function studioApprovalHashMismatch(asset: AssetRecord): boolean {
  return asset.approval.state === "approved"
    && asset.approval.channel === "studio"
    && Boolean(asset.approval.approvedSha256)
    && asset.approval.approvedSha256 !== asset.sha256;
}

function isStudioApproval(asset: AssetRecord): boolean {
  if (asset.lineage !== "current") return false;
  if (asset.approval.state !== "approved" || asset.approval.channel !== "studio") return false;
  if (asset.approval.approvedSha256 && asset.approval.approvedSha256 !== asset.sha256) return false;
  return true;
}

export type ViewStudioQualification =
  | "qc_passed"
  | "qc_failed"
  | "human_accepted_with_deviation"
  | "blocked_hard_failure"
  | "needs_revision"
  | "stale"
  | "needs_human_review";

export interface FailedCheckRow {
  item: string;
  label: string;
  mustPass: boolean;
  kind: IndependentChecklistItem["kind"];
  answer: string;
  evidence: string;
  hardBlock: boolean;
}

function checklistForAsset(store: FileAssetStore, project: ProjectFixture, asset: AssetRecord): IndependentChecklistItem[] {
  const refs = asset.referenceAssetIds.map((id) => {
    const ref = store.listAssets(project.projectId).find((a) => a.assetId === id);
    return ref
      ? { assetId: ref.assetId, sha256: ref.sha256, role: "reference", approved: ref.approval.state === "approved", lineage: ref.lineage, deliverableType: ref.deliverableType, view: ref.view }
      : undefined;
  }).filter((r): r is NonNullable<typeof r> => Boolean(r));
  return buildImageChecklist({
    deliverableType: asset.deliverableType,
    project,
    entityCode: asset.entityCode,
    referenceView: asset.view,
    references: refs,
  });
}

/** Mandatory technical and identity failures are never overridable by creative acceptance. */
export function isHardMandatoryFailure(kind: IndependentChecklistItem["kind"], mustPass: boolean): boolean {
  if (!mustPass) return false;
  return kind === "technical" || kind === "identity";
}

export function classifyQcAnswers(
  report: QcReport | undefined,
  checklist: IndependentChecklistItem[],
): { failed: FailedCheckRow[]; hardFailed: FailedCheckRow[]; creativeFailed: FailedCheckRow[] } {
  const byId = new Map(checklist.map((entry) => [entry.item, entry]));
  const failed: FailedCheckRow[] = [];
  for (const answer of report?.answers ?? []) {
    if (answer.answer !== "fail" && !(answer.mustPass && answer.answer === "not_visible")) continue;
    const meta = byId.get(answer.item);
    const kind = meta?.kind ?? "composition";
    const mustPass = answer.mustPass;
    const row: FailedCheckRow = {
      item: answer.item,
      label: meta?.description ?? answer.item,
      mustPass,
      kind,
      answer: answer.answer,
      evidence: answer.evidence,
      hardBlock: answer.answer === "not_visible" && mustPass ? true : isHardMandatoryFailure(kind, mustPass),
    };
    failed.push(row);
  }
  const hardFailed = failed.filter((row) => row.hardBlock);
  const creativeFailed = failed.filter((row) => !row.hardBlock);
  return { failed, hardFailed, creativeFailed };
}

export function acceptsCreativeFailures(input: {
  report: QcReport;
  evaluation: QcEvaluationRecord;
  acceptance: CreativeAcceptanceRecord;
  asset: Pick<AssetRecord, "assetId" | "sha256" | "lineage">;
}): boolean {
  const record = input.acceptance;
  if (record.assetId !== input.asset.assetId || record.assetSha256 !== input.asset.sha256 || record.lineage !== input.asset.lineage) return false;
  if (record.qcEvaluationId !== input.evaluation.packetId) return false;
  if (record.decisionType !== "accepted_with_deviation") return false;
  const failedIds = input.report.answers
    .filter((a) => a.answer === "fail" || (a.mustPass && a.answer === "not_visible"))
    .map((a) => a.item)
    .sort();
  if (!failedIds.length) return false;
  const accepted = [...record.acceptedItemIds].sort();
  return failedIds.length === accepted.length && failedIds.every((id, index) => id === accepted[index]);
}

export function referenceViewStudioQualification(
  store: FileAssetStore,
  project: ProjectFixture,
  asset: AssetRecord,
): {
  status: ViewStudioQualification;
  report?: QcReport;
  evaluation: QcEvaluationRecord | null;
  acceptance: CreativeAcceptanceRecord | null;
  failed: FailedCheckRow[];
  hardFailed: FailedCheckRow[];
  creativeFailed: FailedCheckRow[];
  blockerMessage?: string;
} {
  const projectDir = store.projectDir(project.projectId);
  const evaluation = readQcEvaluation(projectDir, asset.assetId);
  const effective = readEffectiveQcReport(projectDir, asset.assetId);
  const report = effective?.report;
  const checklist = checklistForAsset(store, project, asset);
  const { failed, hardFailed, creativeFailed } = classifyQcAnswers(report, checklist);

  if (asset.lineage === "stale" || studioApprovalHashMismatch(asset)) {
    return { status: "stale", report, evaluation, acceptance: null, failed, hardFailed, creativeFailed, blockerMessage: "Asset lineage or content hash is stale." };
  }

  if (!isAaravReferenceAsset(project.projectId, asset) && humanVerificationPendingForAsset(store, project.projectId, asset)) {
    return { status: "needs_human_review", report, evaluation, acceptance: null, failed, hardFailed, creativeFailed, blockerMessage: "Identity mark human verification is required first." };
  }

  const acceptance = readCreativeAcceptance(store, project.projectId, asset.assetId);
  if (acceptance && evaluation && report && acceptsCreativeFailures({ report, evaluation, acceptance, asset }) && isStudioApproval(asset)) {
    return { status: "human_accepted_with_deviation", report, evaluation, acceptance, failed, hardFailed, creativeFailed };
  }

  if (report?.verdict === "fix") {
    return {
      status: "needs_revision",
      report,
      evaluation,
      acceptance: null,
      failed,
      hardFailed,
      creativeFailed,
      blockerMessage: "Automated QC marked this asset for repair before Studio approval.",
    };
  }

  if (report?.verdict === "pass" && !failed.some((f) => f.mustPass && (f.answer === "fail" || f.answer === "not_visible"))) {
    return { status: "qc_passed", report, evaluation, acceptance: null, failed, hardFailed, creativeFailed };
  }

  if (hardFailed.length > 0) {
    const first = hardFailed[0]!;
    return {
      status: "blocked_hard_failure",
      report,
      evaluation,
      acceptance: null,
      failed,
      hardFailed,
      creativeFailed,
      blockerMessage: `Hard blocker: ${first.item} — ${first.evidence}`,
    };
  }

  if (creativeFailed.length > 0) {
    return { status: "qc_failed", report, evaluation, acceptance: null, failed, hardFailed, creativeFailed };
  }

  return {
    status: "qc_failed",
    report,
    evaluation,
    acceptance: null,
    failed,
    hardFailed,
    creativeFailed,
    blockerMessage: report ? `Automated QC verdict: ${report.verdict}.` : "No authoritative QC report is stored.",
  };
}

export function referenceViewCountsForG1(store: FileAssetStore, project: ProjectFixture, asset: AssetRecord): boolean {
  const q = referenceViewStudioQualification(store, project, asset);
  if (q.status === "qc_passed") return isStudioApproval(asset);
  if (q.status === "human_accepted_with_deviation") return isStudioApproval(asset);
  return false;
}