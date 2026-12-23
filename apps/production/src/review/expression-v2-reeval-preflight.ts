import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ledgerPolicy, loadConfig } from "../config.ts";
import { openCallBook } from "../cost/ledger.ts";
import { projectReport } from "../cost/report.ts";
import { buildImageChecklist, type ApprovedReference } from "../qc/checklist-v2.ts";
import { EXPRESSION_QC_CHECKLIST_VERSION, expressionSpecForReviewer } from "../qc/expression-checklist.ts";
import { expandReviewerImages } from "../qc/face-crops.ts";
import { QC_VISION_MODEL, quoteVisionReview } from "../qc/gemini-reviewer.ts";
import { semanticItems } from "../qc/semantic-reviewer.ts";
import { measureImage } from "../qc/review.ts";
import { technicalChecks } from "../qc/technical-v2.ts";
import type { ProjectFixture } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { PAID_CONFIRM_PHRASES } from "./paid-execution-auth.ts";

export const V2_SIMPLE_BATCH_POINTER = "expression-vision-reeval/latest-v2-simple-batch.json";

export interface ExpressionV2ReevalPreflightAsset {
  assetId: string;
  character: string;
  expression: string;
  sha256: string;
  oldV1BatchVerdict: string | null;
  parentAssetId: string | null;
  references: Array<{ assetId: string; sha256: string; view: string | undefined }>;
  expressionSpec: Record<string, unknown> | null;
  checklistVersion: string;
  semanticItemIds: string[];
  checklistItemCount: number;
  visionImageCount: number;
  estimateUsd: string;
  localTechnical: { allPass: boolean; fails: string[] };
  existingV2Evaluation: boolean;
}

export interface ExpressionV2ReevalPreflight {
  checklistVersion: string;
  projectId: string;
  model: string;
  visionCallCount: number;
  estimatePerCallUsd: string;
  estimateTotalUsd: string;
  authorizationPhrase: string;
  authorized: false;
  ledger: {
    budgetUsd: string;
    remainingUsd: string;
    remainingCallSlots: number;
    projectSpendUsd: string;
  };
  blockers: string[];
  ready: boolean;
  assets: ExpressionV2ReevalPreflightAsset[];
  note: string;
}

function approvedReferences(
  store: FileAssetStore,
  projectId: string,
  asset: ReturnType<FileAssetStore["listAssets"]>[number],
  project: ProjectFixture,
): ApprovedReference[] {
  const g1Only = project.lookDevApprovalGate === "g1_only";
  return (asset.referenceAssetIds ?? []).map((id) => {
    const ref = store.getAsset(projectId, id);
    return {
      assetId: ref.assetId,
      sha256: ref.sha256,
      role: "character_identity",
      approved: g1Only ? ref.lineage === "current" : ref.approval.state === "approved" && ref.approval.channel === "studio",
      lineage: ref.lineage,
      deliverableType: ref.deliverableType,
      view: ref.view,
    };
  });
}

function listExpressionAssets(store: FileAssetStore, projectId: string) {
  return store
    .listAssets(projectId)
    .filter((asset) => asset.deliverableType === "expression_set" && asset.lineage === "current")
    .sort((left, right) => left.entityCode.localeCompare(right.entityCode) || (left.view ?? "").localeCompare(right.view ?? ""));
}

function loadV1BatchVerdict(projectDir: string, assetId: string, v1BatchId: string | null): string | null {
  if (!v1BatchId) return null;
  const path = join(projectDir, "expression-vision-reeval", v1BatchId, `${assetId}.json`);
  if (!existsSync(path)) return null;
  return (JSON.parse(readFileSync(path, "utf8")) as { report: { verdict: string } }).report.verdict;
}

function hasExistingV2Eval(projectDir: string, assetId: string): boolean {
  const pointer = join(projectDir, V2_SIMPLE_BATCH_POINTER);
  if (!existsSync(pointer)) return false;
  const { batchId } = JSON.parse(readFileSync(pointer, "utf8")) as { batchId: string };
  const path = join(projectDir, "expression-vision-reeval", batchId, `${assetId}.json`);
  if (!existsSync(path)) return false;
  const body = JSON.parse(readFileSync(path, "utf8")) as { report: { answers: Array<{ item: string }> } };
  return body.report.answers.some((row) => row.item === "character_identity" || row.item === "requested_expression_present");
}

export function buildExpressionV2ReevalPreflight(input: {
  store: FileAssetStore;
  project: ProjectFixture;
  projectId: string;
  v1BatchId?: string | null;
}): ExpressionV2ReevalPreflight {
  const blockers: string[] = [];
  const projectDir = input.store.projectDir(input.projectId);
  const assets = listExpressionAssets(input.store, input.projectId);
  if (assets.length !== 10) blockers.push(`Expected 10 expression assets, found ${assets.length}.`);
  const aspectRatio = input.project.filmStyle.portraitAspectRatio ?? "3:4";

  const rows: ExpressionV2ReevalPreflightAsset[] = assets.map((asset) => {
    const imagePath = join(projectDir, "assets", asset.assetId, "image.png");
    if (!existsSync(imagePath)) blockers.push(`${asset.assetId}: missing image.png`);
    const spec = expressionSpecForReviewer(input.project, asset.entityCode, asset.view ?? "");
    if (!spec) blockers.push(`${asset.assetId}: missing expression bible row for ${asset.view}`);
    const references = approvedReferences(input.store, input.projectId, asset, input.project);
    if (references.length < 4) blockers.push(`${asset.assetId}: fewer than 4 reference ids`);
    for (const ref of references) {
      const path = join(projectDir, "assets", ref.assetId, "image.png");
      if (!existsSync(path)) blockers.push(`${ref.assetId}: missing reference image`);
    }
    const checklist = buildImageChecklist({
      deliverableType: "expression_set",
      project: input.project,
      entityCode: asset.entityCode,
      expressionId: asset.view,
      references,
    });
    const semanticIds = semanticItems(checklist).map((row) => row.item);
    const expectedSemantic = new Set(["character_identity", "requested_expression_present"]);
    if (semanticIds.length !== 2 || semanticIds.some((id) => !expectedSemantic.has(id))) {
      blockers.push(`${asset.assetId}: unexpected semantic items ${semanticIds.join(", ")}`);
    }
    const targetBytes = existsSync(imagePath) ? readFileSync(imagePath) : Buffer.alloc(0);
    const refPayloads = references.map((ref) => ({
      assetId: ref.assetId,
      bytes: readFileSync(join(projectDir, "assets", ref.assetId, "image.png")),
      purpose: `approved ${ref.view ?? "view"} reference`,
    }));
    const expandedCount = expandReviewerImages([
      { role: "target", label: "expression", assetId: asset.assetId, mimeType: "image/png", bytes: targetBytes },
      ...refPayloads.map((ref) => ({
        role: "reference" as const,
        label: "identity",
        assetId: ref.assetId,
        mimeType: "image/png" as const,
        bytes: ref.bytes,
      })),
    ]).length;
    const quote = quoteVisionReview({ imageCount: expandedCount, textTokens: 3000, model: QC_VISION_MODEL });
    const measured = measureImage(targetBytes, asset.mimeType);
    const technical = technicalChecks({ measured, aspectRatio, sceneMean: null });
    const techFails = technical.filter((row) => row.result === "fail").map((row) => row.item);
    const reuse = hasExistingV2Eval(projectDir, asset.assetId);
    return {
      assetId: asset.assetId,
      character: asset.entityCode === "CHAR_KAVYA" ? "Kavya" : "Arjun",
      expression: asset.view ?? "",
      sha256: asset.sha256,
      oldV1BatchVerdict: loadV1BatchVerdict(projectDir, asset.assetId, input.v1BatchId ?? null),
      parentAssetId: asset.parentAssetId ?? null,
      references: references.map((ref) => ({ assetId: ref.assetId, sha256: ref.sha256, view: ref.view })),
      expressionSpec: spec,
      checklistVersion: EXPRESSION_QC_CHECKLIST_VERSION,
      semanticItemIds: semanticIds,
      checklistItemCount: checklist.length,
      visionImageCount: expandedCount,
      estimateUsd: quote.usd.toFixed(8),
      localTechnical: { allPass: techFails.length === 0, fails: techFails },
      existingV2Evaluation: reuse,
    };
  });

  const needsSemantic = rows.filter((row) => !row.existingV2Evaluation);
  const perCallUsd = rows[0] ? Number.parseFloat(rows[0].estimateUsd) : 0;
  const totalUsd = perCallUsd * needsSemantic.length;
  const ledgerPath = join(projectDir, "provider_calls.json");
  const ledgerState = existsSync(ledgerPath) ? JSON.parse(readFileSync(ledgerPath, "utf8")) : { budget: { totalUsd: "50", maxCalls: 200 } };
  const config = loadConfig();
  const budget = ledgerPolicy(config, input.projectId);
  const book = openCallBook(input.store.root, input.projectId, budget);
  const ledger = projectReport(book, input.projectId);

  return {
    checklistVersion: EXPRESSION_QC_CHECKLIST_VERSION,
    projectId: input.projectId,
    model: QC_VISION_MODEL,
    visionCallCount: needsSemantic.length,
    estimatePerCallUsd: perCallUsd.toFixed(6),
    estimateTotalUsd: totalUsd.toFixed(4),
    authorizationPhrase: PAID_CONFIRM_PHRASES.vision_qc,
    authorized: false,
    ledger: {
      budgetUsd: ledger.budgetUsd,
      remainingUsd: ledger.remainingUsd,
      remainingCallSlots: ledgerState.budget.maxCalls - ledger.calls,
      projectSpendUsd: ledger.projectSpendUsd,
    },
    blockers,
    ready: blockers.length === 0 && rows.length === 10,
    assets: rows,
    note:
      needsSemantic.length === 10
        ? "All 10 assets require new paid semantic vision evaluations under v2_simple. Technical QC can run locally without provider calls."
        : `${needsSemantic.length} assets need new semantic calls; ${rows.length - needsSemantic.length} already have v2_simple records in the latest v2 batch pointer.`,
  };
}