import { createHash, randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { AssetRecord, ProjectFixture, QcReport } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { promoteAuthoritativeQc, readEffectiveQcReport } from "../qc/authoritative-qc.ts";
import { assessStoredImage, readQcEvaluation } from "../qc/enforce.ts";
import { parseSupplementalChecks, readSupplementalVisionHint } from "../qc/promote-supplemental.ts";
import { isAaravReferenceSheet } from "./aarav-reference-display.ts";
import { deriveStudioAssetDisplay, humanVerificationPending } from "./studio-display.ts";

export type IdentityMarkOutcome = "mark_correct_own_right" | "mark_wrong_or_absent" | "mark_not_verifiable";

export interface IdentityMarkVerificationRecord {
  id: string;
  at: string;
  projectId: string;
  assetId: string;
  sha256: string;
  inputsHash: string;
  reviewer: string;
  outcome: IdentityMarkOutcome;
  note: string;
  previousWorkflowState: string;
  resultingWorkflowState: string;
  previousQcVerdict: string;
  resultingQcVerdict: string;
  promotionId?: string;
  channel: "studio";
}

export class IdentityMarkRefusal extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IdentityMarkRefusal";
  }
}

const RECORD_DIR = "identity-mark-verifications";
const AUDIT_FILE = "identity-mark-audit.jsonl";

export function readLatestIdentityMarkVerification(
  projectDir: string,
  asset: { assetId: string; sha256: string; inputsHash: string },
): IdentityMarkVerificationRecord | null {
  const path = join(projectDir, RECORD_DIR, `${asset.assetId}.json`);
  if (!existsSync(path)) return null;
  const record = JSON.parse(readFileSync(path, "utf8")) as IdentityMarkVerificationRecord;
  if (record.assetId !== asset.assetId || record.sha256 !== asset.sha256 || record.inputsHash !== asset.inputsHash) return null;
  return record;
}

function writeVerificationRecord(store: FileAssetStore, projectId: string, record: IdentityMarkVerificationRecord): void {
  const dir = join(store.projectDir(projectId), RECORD_DIR);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${record.assetId}.json`), JSON.stringify(record, null, 2));
  appendFileSync(join(store.projectDir(projectId), AUDIT_FILE), `${JSON.stringify(record)}\n`);
}

function updateManifestWorkflow(store: FileAssetStore, projectId: string, assetId: string, qcStatus: string, workflowState: string): void {
  const assets = store.listAssets(projectId).map((asset) => (
    asset.assetId === assetId
      ? { ...asset, qcStatus: qcStatus as typeof asset.qcStatus, workflowState: workflowState as typeof asset.workflowState }
      : asset
  ));
  writeFileSync(join(store.projectDir(projectId), "manifest.json"), JSON.stringify({ projectId, assets }, null, 2));
  const metadataPath = join(store.projectDir(projectId), "assets", assetId, "metadata.json");
  const meta = JSON.parse(readFileSync(metadataPath, "utf8")) as Record<string, unknown>;
  writeFileSync(metadataPath, JSON.stringify({ ...meta, qcStatus, workflowState }, null, 2));
}

function supplementalRawPath(store: FileAssetStore, projectId: string, assetId: string): string | null {
  const path = join(store.projectDir(projectId), "qc-vision-raw-reference-3.1-pro", `${assetId}.json`);
  return existsSync(path) ? path : null;
}

/**
 * Studio identity-mark verification. Does not set Studio image approval — QC promotion only.
 */
export function recordIdentityMarkVerification(
  store: FileAssetStore,
  input: {
    project: ProjectFixture;
    projectId: string;
    assetId: string;
    reviewer: string;
    outcome: IdentityMarkOutcome;
    note: string;
  },
): { record: IdentityMarkVerificationRecord; asset: ReturnType<FileAssetStore["getAsset"]> } {
  const reviewer = input.reviewer.trim();
  if (reviewer.length < 2) throw new IdentityMarkRefusal("A reviewer name is required.");
  if (input.note.trim().length < 8) throw new IdentityMarkRefusal("Verification notes must be at least 8 characters.");
  const asset = store.getAsset(input.projectId, input.assetId);
  if (asset.deliverableType !== "character_reference_sheet") throw new IdentityMarkRefusal("Identity mark verification applies to reference views only.");
  if (asset.lineage === "stale") throw new IdentityMarkRefusal("Stale assets cannot be verified.");

  const previousWorkflowState = asset.workflowState ?? "clear";
  const previousQcVerdict = asset.qcStatus;
  const baseRecord = {
    id: `imv_${randomUUID()}`,
    at: new Date().toISOString(),
    projectId: input.projectId,
    assetId: asset.assetId,
    sha256: asset.sha256,
    inputsHash: asset.inputsHash,
    reviewer,
    outcome: input.outcome,
    note: input.note.trim(),
    previousWorkflowState,
    previousQcVerdict,
    channel: "studio" as const,
    promotionId: undefined as string | undefined,
    resultingWorkflowState: previousWorkflowState,
    resultingQcVerdict: previousQcVerdict,
  };

  const parentId = asset.parentAssetId ?? asset.referenceAssetIds[0];
  if (!parentId) throw new IdentityMarkRefusal("Missing parent design reference.");
  const parent = store.getAsset(input.projectId, parentId);
  const refs = [{
    assetId: parent.assetId,
    sha256: parent.sha256,
    role: "character_identity" as const,
    approved: parent.approval.state === "approved",
    lineage: parent.lineage,
    deliverableType: parent.deliverableType,
    view: parent.view,
  }];
  const prompt = readFileSync(join(store.projectDir(input.projectId), "assets", asset.assetId, "prompt.txt"), "utf8");
  const bytes = store.readBytes(asset);

  if (input.outcome === "mark_correct_own_right") {
    const raw = supplementalRawPath(store, input.projectId, asset.assetId);
    if (!raw) throw new IdentityMarkRefusal("No supplemental vision record exists to reassess. Authorized vision QC must exist before human promotion.");
    const checks = parseSupplementalChecks(raw).map((c) => (
      c.item === "mark_side"
        ? {
            ...c,
            answer: "pass" as const,
            evidence: `Studio reviewer ${reviewer} verified own-right eyebrow scar on screen-left. ${input.note.trim()}`.slice(0, 280),
            confidence: 1,
          }
        : c
    ));
    const assessed = assessStoredImage({
      asset,
      bytes,
      project: input.project,
      aspectRatio: "3:4",
      references: refs,
      referenceView: asset.view,
      generationPrompt: prompt,
      semanticAnswers: checks,
      semanticRuntimeReady: true,
    });
    if (assessed.report.verdict !== "pass") {
      throw new IdentityMarkRefusal(`Human verification could not produce a passing authoritative QC result: ${assessed.report.verdict}.`);
    }
    const promoted = promoteAuthoritativeQc(store, {
      projectId: input.projectId,
      assetId: asset.assetId,
      report: { ...assessed.report, workflowState: "clear" },
      evaluation: assessed.evaluation,
      promotedBy: reviewer,
      reason: `Studio identity mark verification: correct on own-right. ${input.note.trim()}`,
      source: {
        kind: "policy_reassessment",
        rawResponsePath: raw,
        packetId: assessed.packet.packetId,
      },
    });
    const record: IdentityMarkVerificationRecord = {
      ...baseRecord,
      resultingWorkflowState: "clear",
      resultingQcVerdict: "pass",
      promotionId: promoted.promotion.promotionId,
    };
    writeVerificationRecord(store, input.projectId, record);
    return { record, asset: promoted.asset };
  }

  if (input.outcome === "mark_wrong_or_absent") {
    const record: IdentityMarkVerificationRecord = {
      ...baseRecord,
      resultingWorkflowState: "clear",
      resultingQcVerdict: "fail",
    };
    writeVerificationRecord(store, input.projectId, record);
    updateManifestWorkflow(store, input.projectId, asset.assetId, "fail", "clear");
    return { record, asset: store.getAsset(input.projectId, asset.assetId) };
  }

  const record: IdentityMarkVerificationRecord = {
    ...baseRecord,
    resultingWorkflowState: "needs_person",
    resultingQcVerdict: "fail",
  };
  writeVerificationRecord(store, input.projectId, record);
  updateManifestWorkflow(store, input.projectId, asset.assetId, "fail", "needs_person");
  return { record, asset: store.getAsset(input.projectId, asset.assetId) };
}

export function verificationFingerprint(record: IdentityMarkVerificationRecord): string {
  return createHash("sha256").update(JSON.stringify({
    assetId: record.assetId,
    sha256: record.sha256,
    outcome: record.outcome,
    at: record.at,
  })).digest("hex").slice(0, 16);
}

export function humanVerificationPendingForAsset(store: FileAssetStore, projectId: string, asset: AssetRecord): boolean {
  if (isAaravReferenceSheet(projectId, asset)) return false;
  const report = readEffectiveQcReport(store.projectDir(projectId), asset.assetId)?.report;
  const evaluation = readQcEvaluation(store.projectDir(projectId), asset.assetId);
  const markVerification = readLatestIdentityMarkVerification(store.projectDir(projectId), asset);
  const display = deriveStudioAssetDisplay({
    asset: { qcStatus: asset.qcStatus, workflowState: asset.workflowState, approval: asset.approval },
    report,
    evaluation,
    markVerification,
    supplementalVision: readSupplementalVisionHint(store.projectDir(projectId), asset.assetId),
  });
  return humanVerificationPending(display);
}