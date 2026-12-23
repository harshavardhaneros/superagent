import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { QcReport } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import type { QcEvaluationRecord } from "./enforce.ts";

export const AUTHORITATIVE_QC_FILENAME = "qc-authoritative.json";
export const PLACEHOLDER_QC_FILENAME = "qc.json";

export interface QcPromotionRecord {
  promotionId: string;
  at: string;
  projectId: string;
  assetId: string;
  promotedBy: string;
  reason: string;
  source: {
    kind: "supplemental_vision" | "policy_reassessment" | "expression_vision_reeval";
    expressionReevalId?: string;
    expressionReevalBatchId?: string;
    assetSha256?: string;
    supplementalSummaryPath?: string;
    rawResponsePath?: string;
    model?: string;
    modelVersion?: string;
    packetId: string;
  };
  preserved: {
    placeholderQcPath: string;
    placeholderQcSha256: string;
    placeholderVerdict: string;
    unchanged: true;
  };
  authoritative: {
    path: string;
    verdict: QcReport["verdict"];
    packetId: string;
    evaluationPath: string;
  };
}

function sha256File(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

/** Prefer promoted authoritative QC; fall back to legacy placeholder `qc.json`. */
export function readEffectiveQcReport(projectDir: string, assetId: string): { report: QcReport; source: "authoritative" | "placeholder" } | undefined {
  const authoritativePath = join(projectDir, "assets", assetId, AUTHORITATIVE_QC_FILENAME);
  if (existsSync(authoritativePath)) {
    return { report: JSON.parse(readFileSync(authoritativePath, "utf8")) as QcReport, source: "authoritative" };
  }
  const placeholderPath = join(projectDir, "assets", assetId, PLACEHOLDER_QC_FILENAME);
  if (!existsSync(placeholderPath)) return undefined;
  return { report: JSON.parse(readFileSync(placeholderPath, "utf8")) as QcReport, source: "placeholder" };
}

/**
 * Promotes a validated QC report without overwriting historical placeholder qc.json files.
 * Updates manifest workflow/qcStatus and `qc-evaluations` for gate checks.
 */
export function promoteAuthoritativeQc(
  store: FileAssetStore,
  input: {
    projectId: string;
    assetId: string;
    report: QcReport;
    evaluation: QcEvaluationRecord;
    promotedBy: string;
    reason: string;
    source: QcPromotionRecord["source"];
  },
): { asset: ReturnType<FileAssetStore["getAsset"]>; promotion: QcPromotionRecord } {
  const current = store.getAsset(input.projectId, input.assetId);
  if (input.report.assetId !== input.assetId) throw new Error("Report assetId mismatch.");
  if (input.evaluation.assetId !== input.assetId) throw new Error("Evaluation assetId mismatch.");
  if (current.sha256 !== input.evaluation.sha256 || current.inputsHash !== input.evaluation.inputsHash) {
    throw new Error("Promotion does not match the stored asset version.");
  }
  const placeholderPath = join(store.projectDir(input.projectId), "assets", input.assetId, PLACEHOLDER_QC_FILENAME);
  if (!existsSync(placeholderPath)) throw new Error("Historical placeholder qc.json is missing.");
  const placeholder = JSON.parse(readFileSync(placeholderPath, "utf8")) as QcReport;
  const authoritativePath = join(store.projectDir(input.projectId), "assets", input.assetId, AUTHORITATIVE_QC_FILENAME);
  const promotion: QcPromotionRecord = {
    promotionId: `qcp_${randomUUID()}`,
    at: new Date().toISOString(),
    projectId: input.projectId,
    assetId: input.assetId,
    promotedBy: input.promotedBy,
    reason: input.reason,
    source: input.source,
    preserved: {
      placeholderQcPath: `assets/${input.assetId}/${PLACEHOLDER_QC_FILENAME}`,
      placeholderQcSha256: sha256File(placeholderPath),
      placeholderVerdict: placeholder.verdict,
      unchanged: true,
    },
    authoritative: {
      path: `assets/${input.assetId}/${AUTHORITATIVE_QC_FILENAME}`,
      verdict: input.report.verdict,
      packetId: input.evaluation.packetId,
      evaluationPath: `qc-evaluations/${input.assetId}.json`,
    },
  };
  writeFileSync(authoritativePath, JSON.stringify(input.report, null, 2));
  const evalDir = join(store.projectDir(input.projectId), "qc-evaluations");
  mkdirSync(evalDir, { recursive: true });
  writeFileSync(join(evalDir, `${input.assetId}.json`), JSON.stringify(input.evaluation, null, 2));
  const promoDir = join(store.projectDir(input.projectId), "qc-promotions");
  mkdirSync(promoDir, { recursive: true });
  writeFileSync(join(promoDir, `${promotion.promotionId}.json`), JSON.stringify(promotion, null, 2));
  const updated: typeof current = {
    ...current,
    qcStatus: input.report.verdict,
    workflowState: input.report.workflowState ?? "clear",
    approval: current.approval,
  };
  const assets = store.listAssets(input.projectId).map((asset) => (asset.assetId === input.assetId ? updated : asset));
  writeFileSync(join(store.projectDir(input.projectId), "manifest.json"), JSON.stringify({ projectId: input.projectId, assets }, null, 2));
  const metadataPath = join(store.projectDir(input.projectId), "assets", input.assetId, "metadata.json");
  const meta = JSON.parse(readFileSync(metadataPath, "utf8")) as Record<string, unknown>;
  writeFileSync(metadataPath, JSON.stringify({ ...meta, qcStatus: input.report.verdict, workflowState: input.report.workflowState ?? "clear" }, null, 2));
  const reviewDir = join(store.projectDir(input.projectId), "qc-reviews");
  mkdirSync(reviewDir, { recursive: true });
  const reviewPath = join(reviewDir, `${input.evaluation.packetId}.json`);
  const reviewBody = {
    packetId: input.evaluation.packetId,
    assetId: input.assetId,
    sha256: input.evaluation.sha256,
    inputsHash: input.evaluation.inputsHash,
    verdict: input.report.verdict,
    reviewer: input.evaluation.independentReviewer,
    approvalWritten: false as const,
    promotionId: promotion.promotionId,
  };
  if (!existsSync(reviewPath)) writeFileSync(reviewPath, JSON.stringify(reviewBody, null, 2));
  return { asset: updated, promotion };
}