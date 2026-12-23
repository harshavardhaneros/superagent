import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { AssetRecord, QcReport } from "../schemas.ts";
import { readEffectiveQcReport } from "./authoritative-qc.ts";
import { qcStillApplies, type IndependentQcPacket } from "./independent.ts";
import { readQcEvaluation, type QcEvaluationRecord } from "./enforce.ts";
import { resolveTaskQcMetadata } from "./task-qc-registry.ts";

export interface CachedQcHit {
  report: QcReport;
  evaluation: QcEvaluationRecord;
  packetId: string;
  reason: string;
}

/**
 * Returns a stored QC result when asset hash, checklist version, and reviewer configuration match.
 * Does not mutate historical files.
 */
export function readCachedQcEvaluation(input: {
  projectDir: string;
  asset: AssetRecord;
  reviewerConfigurationId: string;
}): CachedQcHit | null {
  const evaluation = readQcEvaluation(input.projectDir, input.asset.assetId);
  if (!evaluation || !qcStillApplies(evaluation, input.asset)) return null;
  const extendedPath = join(input.projectDir, "qc-evaluations", `${input.asset.assetId}.provenance.json`);
  if (existsSync(extendedPath)) {
    const provenance = JSON.parse(readFileSync(extendedPath, "utf8")) as { reviewerConfigurationId?: string; checklistVersion?: string };
    const meta = resolveTaskQcMetadata(input.asset.deliverableType);
    if (provenance.reviewerConfigurationId !== input.reviewerConfigurationId) return null;
    if (provenance.checklistVersion && provenance.checklistVersion !== meta.checklistVersion) return null;
  } else {
    /** Legacy evaluations without provenance are not reused for independent re-QC batches. */
    return null;
  }
  const effective = readEffectiveQcReport(input.projectDir, input.asset.assetId);
  if (!effective?.report || effective.report.verdict !== evaluation.verdict) return null;
  return {
    report: effective.report,
    evaluation,
    packetId: evaluation.packetId,
    reason: "Reused stored QC for matching asset hash, checklist version, and reviewer configuration.",
  };
}

export function writeQcProvenance(projectDir: string, assetId: string, data: {
  reviewerConfigurationId: string;
  checklistVersion: string;
  reviewerMode: "local_cpu" | "paid_gemini" | "defer_to_agent" | "claude_code_opus";
  reviewerModel?: string;
  evaluatedAt: string;
  packetId: string;
  faceScorerId?: string;
  faceScore?: number | null;
}) {
  mkdirSync(join(projectDir, "qc-evaluations"), { recursive: true });
  writeFileSync(join(projectDir, "qc-evaluations", `${assetId}.provenance.json`), JSON.stringify(data, null, 2));
}