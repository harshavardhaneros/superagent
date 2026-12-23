import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readEffectiveQcReport } from "../qc/authoritative-qc.ts";
import { buildImageChecklist } from "../qc/checklist-v2.ts";
import { readQcEvaluation } from "../qc/enforce.ts";
import { classifyQcAnswers, acceptsCreativeFailures } from "../qc/view-qualification.ts";
import type { AssetRecord, ProjectFixture } from "../schemas.ts";
import { FileAssetStore } from "../storage/fs-store.ts";
import { ReviewRefusal, type ReviewAuditEvent } from "./decisions.ts";

export interface CreativeAcceptanceRecord {
  id: string;
  projectId: string;
  assetId: string;
  assetSha256: string;
  lineage: "current" | "stale";
  qcEvaluationId: string;
  acceptedItemIds: string[];
  actor: string;
  at: string;
  reason: string;
  decisionType: "accepted_with_deviation";
  channel: "studio";
}

const ACCEPT_DIR = "creative-acceptances";

export function readCreativeAcceptance(store: FileAssetStore, projectId: string, assetId: string): CreativeAcceptanceRecord | null {
  const path = join(store.projectDir(projectId), ACCEPT_DIR, `${assetId}.json`);
  if (!existsSync(path)) return null;
  const parsed = JSON.parse(readFileSync(path, "utf8")) as CreativeAcceptanceRecord;
  if (parsed.assetId !== assetId || parsed.projectId !== projectId) return null;
  return parsed;
}

function writeAcceptance(store: FileAssetStore, record: CreativeAcceptanceRecord): void {
  const dir = join(store.projectDir(record.projectId), ACCEPT_DIR);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${record.assetId}.json`), JSON.stringify(record, null, 2));
}

function checklistRefs(store: FileAssetStore, projectId: string, asset: AssetRecord) {
  return asset.referenceAssetIds.map((id) => store.getAsset(projectId, id)).map((ref) => ({
    assetId: ref.assetId,
    sha256: ref.sha256,
    role: "reference",
    approved: ref.approval.state === "approved",
    lineage: ref.lineage,
    deliverableType: ref.deliverableType,
    view: ref.view,
  }));
}

export interface CreativeAcceptanceInput {
  projectId: string;
  project: ProjectFixture;
  assetId: string;
  reviewer: string;
  reason: string;
  acknowledgedItemIds: string[];
}

export function recordCreativeAcceptance(
  store: FileAssetStore,
  input: CreativeAcceptanceInput,
): { asset: AssetRecord; acceptance: CreativeAcceptanceRecord; audit: ReviewAuditEvent } {
  const reviewer = input.reviewer.trim();
  const reason = input.reason.trim();
  if (reviewer.length < 2) throw new ReviewRefusal("A reviewer name is required.");
  if (reason.length < 8) throw new ReviewRefusal("Acceptance reason must be at least 8 characters.");
  const asset = store.getAsset(input.projectId, input.assetId);
  if (asset.lineage === "stale") throw new ReviewRefusal(`${asset.assetId} is stale and cannot be accepted.`);
  if (asset.approval.state === "approved") throw new ReviewRefusal(`${asset.assetId} is already approved.`);
  if (asset.deliverableType !== "character_reference_sheet") throw new ReviewRefusal("Creative acceptance applies to reference views only.");

  const effective = readEffectiveQcReport(store.projectDir(input.projectId), asset.assetId);
  const report = effective?.report;
  if (!report) throw new ReviewRefusal("No authoritative QC report is stored for this asset.");
  if (report.verdict === "pass") throw new ReviewRefusal("QC already passed. Use normal Studio approval.");

  const evaluation = readQcEvaluation(store.projectDir(input.projectId), asset.assetId);
  if (!evaluation || evaluation.lineage !== asset.lineage || evaluation.sha256 !== asset.sha256) {
    throw new ReviewRefusal("The stored QC evaluation does not match this asset version.");
  }

  const checklist = buildImageChecklist({
    deliverableType: asset.deliverableType,
    project: input.project,
    entityCode: asset.entityCode,
    referenceView: asset.view,
    references: checklistRefs(store, input.projectId, asset),
  });
  const { failed, hardFailed, creativeFailed } = classifyQcAnswers(report, checklist);
  if (hardFailed.length > 0) {
    throw new ReviewRefusal(`Hard QC failure cannot be accepted: ${hardFailed.map((f) => f.item).join(", ")}.`);
  }
  if (creativeFailed.length === 0) {
    throw new ReviewRefusal("There are no eligible creative deviations to accept on this asset.");
  }
  const expected = creativeFailed.map((f) => f.item).sort();
  const acknowledged = [...new Set(input.acknowledgedItemIds)].sort();
  if (expected.length !== acknowledged.length || !expected.every((id, i) => id === acknowledged[i])) {
    throw new ReviewRefusal(`Acknowledged items must match every eligible failed item exactly: ${expected.join(", ")}.`);
  }

  const acceptance: CreativeAcceptanceRecord = {
    id: `cacc_${randomUUID()}`,
    projectId: input.projectId,
    assetId: asset.assetId,
    assetSha256: asset.sha256,
    lineage: asset.lineage,
    qcEvaluationId: evaluation.packetId,
    acceptedItemIds: acknowledged,
    actor: reviewer,
    at: new Date().toISOString(),
    reason,
    decisionType: "accepted_with_deviation",
    channel: "studio",
  };

  if (!acceptsCreativeFailures({
    report,
    evaluation,
    acceptance,
    asset,
  })) {
    throw new ReviewRefusal("Creative acceptance record could not be validated against QC.");
  }

  writeAcceptance(store, acceptance);
  const updated = store.setApproval(input.projectId, asset.assetId, {
    state: "approved",
    by: reviewer,
    at: acceptance.at,
    note: reason,
    channel: "studio",
    approvedSha256: asset.sha256,
    decisionKind: "accepted_with_deviation",
    acceptedItemIds: acknowledged,
    qcEvaluationId: evaluation.packetId,
  });

  const audit: ReviewAuditEvent = {
    id: `rev_${randomUUID()}`,
    at: acceptance.at,
    projectId: input.projectId,
    assetId: asset.assetId,
    decision: "accept_with_deviation",
    reviewer,
    note: reason,
    previousState: asset.approval.state,
    result: "applied",
    approvedSha256: asset.sha256,
    acceptedItemIds: acknowledged,
    qcEvaluationId: evaluation.packetId,
  };
  store.appendReviewAudit(input.projectId, audit);
  return { asset: updated, acceptance, audit };
}

export function listCreativeAcceptances(store: FileAssetStore, projectId: string): CreativeAcceptanceRecord[] {
  const dir = join(store.projectDir(projectId), ACCEPT_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .map((name) => JSON.parse(readFileSync(join(dir, name), "utf8")) as CreativeAcceptanceRecord);
}