import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { AUTHORITATIVE_QC_FILENAME, PLACEHOLDER_QC_FILENAME, readEffectiveQcReport } from "../qc/authoritative-qc.ts";
import { detectExpressionChecklistVersion, expressionSpecForReviewer, EXPRESSION_QC_CHECKLIST_VERSION } from "../qc/expression-checklist.ts";
import { loadLadderForAsset } from "../qc/repair-ladder.ts";
import { answerIsSemanticPlaceholder, REVIEWER_EXECUTION_FAILED_EVIDENCE } from "../qc/observation-state.ts";
import type { AssetRecord, ProjectFixture, QcReport } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import {
  buildExpressionChecklistRows,
  buildExpressionVisionReevalDisplay,
  resolveExpressionVisionReevalProjectDir,
  type ExpressionVisionReevalRow,
  type StoredExpressionVisionReeval,
} from "./expression-vision-reeval-display.ts";
import { buildExpressionV2ReevalPreflight, V2_SIMPLE_BATCH_POINTER, type ExpressionV2ReevalPreflight } from "./expression-v2-reeval-preflight.ts";

export const PAGE_BUILD = "2026-12-16-expression-qc-dashboard-v5";

export const PENDING_AUTHORIZED_REEVAL_ASSET_IDS = new Set([
  "ast_ffbca5fd-ae3c-4730-ae1a-bc824689465f",
  "ast_240b11ee-f2ad-40b7-841f-20f6bbf351c6",
]);

const TECHNICAL_ITEMS = new Set([
  "image_readable",
  "aspect_ratio",
  "not_blank",
  "no_unwanted_text",
  "no_watermark",
  "colour_match",
  "format",
]);

export interface DashboardChecklistRow extends ExpressionVisionReevalRow {
  requirement: string;
  reason: string;
  specSource: string;
  applicable: boolean;
  evidenceValidated: boolean;
  markSideIsolated: boolean;
}

export interface DashboardBatchSummary {
  batchId: string;
  createdAt: string | null;
  model: string | null;
  evaluated: number;
  assetFiles: number;
  complete: boolean;
  verdicts: { pass: number; fail: number; fix: number; needs_person: number };
  uncertainCount: number;
  needsReconcileCount: number;
  verdictChangedCount: number;
  batchCostUsd: string;
  provenance: {
    latestBatchPointer: string;
    batchDir: string;
    batchSummaryPath: string | null;
    ledgerPath: string;
  };
}

export interface DashboardAssetCard {
  assetId: string;
  characterCode: string;
  characterName: string;
  expression: string;
  sha256: string;
  imageUrl: string;
  originalQc: {
    verdict: string;
    sourceFile: "qc.json" | "qc-authoritative.json" | "missing";
    promoted: boolean;
    promotionId: string | null;
    semanticAvailable: boolean | null;
  };
  effectiveQcVerdict: string;
  visionReeval: {
    present: boolean;
    reevalId: string | null;
    verdict: string | null;
    semanticAvailable: boolean;
    technicalAllPass: boolean;
    providerCallId: string | null;
    providerCallState: string | null;
    hashMatch: boolean;
  };
  outcome: "pass" | "fail_genuine" | "fail_uncertain" | "missing";
  uncertainReason: string | null;
  failureHeadline: string | null;
  pendingAuthorizedReeval: boolean;
  verdictDisagrees: boolean;
  expressionSpec: Record<string, unknown> | null;
  characterMarks: string;
  verdictExplanation: string;
  visionChecklist: DashboardChecklistRow[];
  originalChecklist: DashboardChecklistRow[];
  comparison: Array<{
    item: string;
    label: string;
    originalAnswer: string;
    visionAnswer: string;
    changed: boolean;
    note: string;
  }>;
  repairHistory: Array<{
    attemptNo: number;
    assetId: string;
    repairAction: string;
    qcVerdict: string;
    targetedItems?: string[];
  }> | null;
  provenance: {
    reevalFile: string | null;
    placeholderQc: string;
    authoritativeQc: string | null;
  };
  checklistVersion: string;
  activePipelineVersion: string;
  semanticSimple: { characterIdentity: DashboardChecklistRow | null; expressionPresent: DashboardChecklistRow | null };
  technicalRows: DashboardChecklistRow[];
  v1Vision: {
    batchId: string;
    checklistVersion: string;
    verdict: string | null;
    characterIdentity: string | null;
    expressionPresent: string | null;
    technicalAllPass: boolean;
  };
  v2Simple: {
    status: "not_run" | "complete" | "partial";
    batchId: string | null;
    verdict: string | null;
    characterIdentity: string | null;
    expressionPresent: string | null;
    technicalAllPass: boolean | null;
    model: string | null;
    evaluatedAt: string | null;
    evidence: { characterIdentity: string; expressionPresent: string };
  };
  localTechnical: { allPass: boolean; fails: string[] };
  v2SimpleChecklist: DashboardChecklistRow[];
}

export interface ExpressionQcDashboardPayload {
  build: string;
  projectId: string;
  generatedAt: string;
  selectedBatchId: string;
  v1LegacyBatchId: string;
  v2SimpleBatchId: string | null;
  v2SimplePreflight: ExpressionV2ReevalPreflight;
  batches: Array<{ batchId: string; createdAt: string | null; assetFiles: number; complete: boolean }>;
  summary: DashboardBatchSummary;
  assets: DashboardAssetCard[];
  dataRoots: { storeRoot: string; visionProjectDir: string };
}

function readPlaceholderQc(projectDir: string, assetId: string): QcReport | undefined {
  const path = join(projectDir, "assets", assetId, PLACEHOLDER_QC_FILENAME);
  if (!existsSync(path)) return undefined;
  return JSON.parse(readFileSync(path, "utf8")) as QcReport;
}

function findPromotionForAsset(projectDir: string, assetId: string): { promotionId: string } | null {
  const dir = join(projectDir, "qc-promotions");
  if (!existsSync(dir)) return null;
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".json")) continue;
    const body = JSON.parse(readFileSync(join(dir, name), "utf8")) as { assetId?: string; promotionId?: string };
    if (body.assetId === assetId && body.promotionId) return { promotionId: body.promotionId };
  }
  return null;
}

function specSourceForItem(item: string, project: ProjectFixture, entityCode: string, expressionId: string): string {
  if (TECHNICAL_ITEMS.has(item)) return "Pipeline technical QC (deterministic)";
  if (item.startsWith("expression_")) {
    const spec = expressionSpecForReviewer(project, entityCode, expressionId);
    return spec ? `World Bible expression row (${expressionId})` : "Expression bible";
  }
  if (item === "mark_side" || item.startsWith("identity") || ["age_appearance", "skin_tone", "hair_style", "eye_colour", "body_proportions"].includes(item)) {
    return `Character card / marks (${entityCode})`;
  }
  return "Dynamic image checklist (checklist-v2)";
}

function enrichRows(
  rows: ExpressionVisionReevalRow[],
  project: ProjectFixture,
  asset: AssetRecord,
): DashboardChecklistRow[] {
  return rows.map((row) => {
    const markSideIsolated = row.item === "mark_side" && /Cannot establish screen-side/i.test(row.evidence);
    const executionFailed = answerIsSemanticPlaceholder(row.evidence);
    const evidenceValidated = !executionFailed && !markSideIsolated;
    let reason: string;
    if (executionFailed) {
      reason = "Semantic QC did not complete for this item — provider response or validator blocked scoring.";
    } else if (markSideIsolated) {
      reason = "mark_side model evidence failed contract; isolated as uncertified not_visible (post-fix behavior on new runs).";
    } else if (row.answer === "pass") {
      reason = row.gap ? row.gap : `Passed: ${row.evidence}`;
    } else if (row.answer === "fail") {
      reason = row.gap ?? `Failed mandatory check: ${row.evidence}`;
    } else if (row.answer === "not_visible") {
      reason = row.gap ?? `Could not verify: ${row.evidence}`;
    } else {
      reason = row.evidence;
    }
    return {
      ...row,
      requirement: row.label,
      reason,
      specSource: specSourceForItem(row.item, project, asset.entityCode, asset.view ?? ""),
      applicable: row.checkable,
      evidenceValidated,
      markSideIsolated,
    };
  });
}

export function listExpressionVisionBatches(visionProjectDir: string): Array<{ batchId: string; createdAt: string | null; assetFiles: number; complete: boolean }> {
  const root = join(visionProjectDir, "expression-vision-reeval");
  if (!existsSync(root)) return [];
  const expectedAssets = 10;
  return readdirSync(root)
    .filter((name) => name.startsWith("evq_"))
    .map((batchId) => {
      const dir = join(root, batchId);
      const assetFiles = readdirSync(dir).filter((name) => name.startsWith("ast_") && name.endsWith(".json")).length;
      let createdAt: string | null = null;
      const latestPath = join(root, "latest-batch.json");
      if (existsSync(latestPath)) {
        const latest = JSON.parse(readFileSync(latestPath, "utf8")) as { batchId: string; createdAt?: string };
        if (latest.batchId === batchId) createdAt = latest.createdAt ?? null;
      }
      if (!createdAt) {
        const first = readdirSync(dir).find((n) => n.startsWith("ast_"));
        if (first) {
          createdAt = (JSON.parse(readFileSync(join(dir, first), "utf8")) as { createdAt: string }).createdAt;
        }
      }
      return { batchId, createdAt, assetFiles, complete: assetFiles >= expectedAssets };
    })
    .sort((left, right) => (right.createdAt ?? right.batchId).localeCompare(left.createdAt ?? left.batchId));
}

function loadBatchReevalMap(batchDir: string): Map<string, StoredExpressionVisionReeval> {
  const map = new Map<string, StoredExpressionVisionReeval>();
  if (!existsSync(batchDir)) return map;
  for (const name of readdirSync(batchDir)) {
    if (!name.startsWith("ast_") || !name.endsWith(".json")) continue;
    const body = JSON.parse(readFileSync(join(batchDir, name), "utf8")) as StoredExpressionVisionReeval;
    map.set(body.assetId, body);
  }
  return map;
}

function ledgerCallById(projectDir: string, callId: string | null): { state: string; estimatedCostUsd: string | null; reservedCostUsd: string } | null {
  if (!callId) return null;
  const path = join(projectDir, "provider_calls.json");
  if (!existsSync(path)) return null;
  const state = JSON.parse(readFileSync(path, "utf8")) as { calls: Array<{ id: string; state: string; estimatedCostUsd: string | null; reservedCostUsd: string }> };
  const row = state.calls.find((call) => call.id === callId);
  return row ?? null;
}

function sumBatchVisionCost(projectDir: string, callIds: string[]): string {
  let total = 0;
  for (const id of callIds) {
    const call = ledgerCallById(projectDir, id);
    if (!call) continue;
    const amount = call.estimatedCostUsd ?? call.reservedCostUsd ?? "0";
    total += Number.parseFloat(amount);
  }
  return total.toFixed(8);
}

function classifyUncertain(report: QcReport, semanticAvailable: boolean): { uncertain: boolean; reason: string | null } {
  if (semanticAvailable) {
    const isolatedMark = report.answers.some((a) => a.item === "mark_side" && /Cannot establish screen-side/i.test(a.evidence));
    if (isolatedMark) return { uncertain: true, reason: "mark_side evidence contract isolation" };
    return { uncertain: false, reason: null };
  }
  const exec = report.answers.find((a) => answerIsSemanticPlaceholder(a.evidence));
  if (exec) {
    const detail = exec.evidence.replace(REVIEWER_EXECUTION_FAILED_EVIDENCE, "").trim();
    return { uncertain: true, reason: detail || "Vision reviewer execution failed" };
  }
  return { uncertain: true, reason: "Semantic QC unavailable" };
}

function buildVerdictExplanation(input: {
  outcome: DashboardAssetCard["outcome"];
  uncertainReason: string | null;
  visionRows: DashboardChecklistRow[];
  visionVerdict: string;
  pendingReeval: boolean;
}): string {
  if (input.pendingReeval) {
    return "This asset is on the pending authorized re-evaluation list. The batch record below reflects the December 2026 vision run with mark_side validator cascade — not a new post-fix evaluation.";
  }
  const mandatoryFails = input.visionRows.filter((row) => row.mustPass && row.checkable && row.answer === "fail" && input.outcome === "fail_genuine");
  if (input.outcome === "pass") {
    const optionalFails = input.visionRows.filter((row) => !row.mustPass && row.answer === "fail");
    return optionalFails.length
      ? `Pass: all mandatory checks passed. Optional deviations: ${optionalFails.map((r) => r.label).join(", ")}.`
      : "Pass: all mandatory applicable checks passed with semantic vision available.";
  }
  if (input.outcome === "fail_uncertain") {
    return `Uncertain fail: ${input.uncertainReason ?? "semantic pipeline did not produce scored checklist answers"}. Do not treat as a scored expression failure without re-run.`;
  }
  if (mandatoryFails.length) {
    return `Genuine fail: ${mandatoryFails.map((r) => `${r.label} — ${r.reason}`).join(" ")}`;
  }
  return `Fail verdict (${input.visionVerdict}) — see checklist.`;
}

function loadV2SimpleBatchId(visionProjectDir: string): string | null {
  const pointer = join(visionProjectDir, V2_SIMPLE_BATCH_POINTER);
  if (!existsSync(pointer)) return null;
  const body = JSON.parse(readFileSync(pointer, "utf8")) as { batchId?: string };
  return body.batchId ?? null;
}

function answerFor(rows: DashboardChecklistRow[], itemIds: string[]): string | null {
  for (const id of itemIds) {
    const row = rows.find((entry) => entry.item === id);
    if (row) return row.answer;
  }
  return null;
}

export function loadExpressionQcDashboardData(input: {
  store: FileAssetStore;
  projectId: string;
  project: ProjectFixture;
  batchId?: string;
}): ExpressionQcDashboardPayload {
  const visionProjectDir = resolveExpressionVisionReevalProjectDir(input.store.root, input.projectId);
  const projectDir = input.store.projectDir(input.projectId);
  const batches = listExpressionVisionBatches(visionProjectDir);
  const latestPath = join(visionProjectDir, "expression-vision-reeval", "latest-batch.json");
  const latest = existsSync(latestPath) ? JSON.parse(readFileSync(latestPath, "utf8")) as { batchId: string; createdAt?: string } : null;
  const defaultV1Batch = "evq_2026-12-16T10-23-24-158Z_3a79de19";
  const selectedBatchId = input.batchId ?? (batches.some((b) => b.batchId === defaultV1Batch) ? defaultV1Batch : latest?.batchId ?? batches[0]?.batchId ?? "");
  const v2SimpleBatchId = loadV2SimpleBatchId(visionProjectDir);
  const v2BatchDir = v2SimpleBatchId ? join(visionProjectDir, "expression-vision-reeval", v2SimpleBatchId) : "";
  const v2ReevalMap = v2BatchDir && existsSync(v2BatchDir) ? loadBatchReevalMap(v2BatchDir) : new Map<string, StoredExpressionVisionReeval>();
  const v2PreflightBase = buildExpressionV2ReevalPreflight({
    store: input.store,
    project: input.project,
    projectId: input.projectId,
    v1BatchId: selectedBatchId,
  });
  const v2Preflight = v2SimpleBatchId
    ? { ...v2PreflightBase, visionCallCount: 0, note: `v2_simple batch ${v2SimpleBatchId} complete (${v2ReevalMap.size} assets on disk).` }
    : v2PreflightBase;
  const preflightByAsset = new Map(v2Preflight.assets.map((row) => [row.assetId, row]));
  const batchDir = join(visionProjectDir, "expression-vision-reeval", selectedBatchId);
  const batchSummaryPath = join(batchDir, "batch-summary.json");
  const summaryJson = existsSync(batchSummaryPath)
    ? JSON.parse(readFileSync(batchSummaryPath, "utf8")) as {
      verdicts: DashboardBatchSummary["verdicts"];
      evaluated: number;
      analysisRows: Array<{ assetId: string; oldVerdict: string; newVerdict: string; providerCallId: string }>;
    }
    : null;

  const reevalMap = loadBatchReevalMap(batchDir);
  const expressionAssets = input.store
    .listAssets(input.projectId)
    .filter((asset) => asset.deliverableType === "expression_set" && asset.lineage === "current")
    .sort((left, right) => left.entityCode.localeCompare(right.entityCode) || (left.view ?? "").localeCompare(right.view ?? ""));

  const callIds: string[] = [];
  const cards: DashboardAssetCard[] = expressionAssets.map((asset) => {
    const character = input.project.characters.find((row) => row.code === asset.entityCode);
    const placeholder = readPlaceholderQc(projectDir, asset.assetId);
    const effective = readEffectiveQcReport(projectDir, asset.assetId);
    const promotion = findPromotionForAsset(projectDir, asset.assetId);
    const authPath = join(projectDir, "assets", asset.assetId, AUTHORITATIVE_QC_FILENAME);
    const promoted = Boolean(promotion) || existsSync(authPath);
    const stored = reevalMap.get(asset.assetId);
    if (stored?.providerCallId) callIds.push(stored.providerCallId);

    const originalChecklist = enrichRows(
      buildExpressionChecklistRows(input.store, input.projectId, input.project, asset, placeholder),
      input.project,
      asset,
    );

    let visionChecklist: DashboardChecklistRow[] = [];
    let display: ReturnType<typeof buildExpressionVisionReevalDisplay> | null = null;
    if (stored) {
      display = buildExpressionVisionReevalDisplay(input.store, input.projectId, input.project, asset, stored);
      visionChecklist = enrichRows(display.checklist, input.project, asset);
    }

    let semanticAvailable = false;
    let evalSha: string | undefined;
    const reevalPath = join(batchDir, `${asset.assetId}.json`);
    if (existsSync(reevalPath)) {
      const body = JSON.parse(readFileSync(reevalPath, "utf8")) as { evaluation?: { semanticAvailable?: boolean; sha256?: string } };
      semanticAvailable = body.evaluation?.semanticAvailable === true;
      evalSha = body.evaluation?.sha256;
    }

    const techPass = visionChecklist.filter((r) => TECHNICAL_ITEMS.has(r.item)).every((r) => r.answer === "pass");
    const unc = stored ? classifyUncertain(stored.report, semanticAvailable) : { uncertain: true, reason: "No vision re-evaluation record in selected batch" };
    const visionVerdict = stored?.report.verdict ?? null;
    let outcome: DashboardAssetCard["outcome"] = "missing";
    if (stored && visionVerdict === "pass" && !unc.uncertain) outcome = "pass";
    else if (stored && unc.uncertain) outcome = "fail_uncertain";
    else if (stored && visionVerdict === "fail" && !unc.uncertain) outcome = "fail_genuine";
    else if (stored && visionVerdict === "fail") outcome = "fail_uncertain";

    const pendingAuthorizedReeval = PENDING_AUTHORIZED_REEVAL_ASSET_IDS.has(asset.assetId);
    let failureHeadline: string | null = null;
    if (asset.assetId === "ast_61157af2-b41d-4777-a079-5cdf3a4bb28a") failureHeadline = "expression_eyes — teardrop vs World Bible “moisture without tears”";
    else if (pendingAuthorizedReeval) failureHeadline = "Validator / mark_side cascade (uncertain — authorized re-eval not run)";

    const comparison = originalChecklist.map((orig) => {
      const vis = visionChecklist.find((row) => row.item === orig.item);
      const visionAnswer = vis?.answer ?? "—";
      const changed = vis ? vis.answer !== orig.answer : false;
      let note = "";
      if (!vis) note = "Not in vision re-eval packet";
      else if (changed) note = `Was ${orig.answer} in stored qc.json → ${vis.answer} in vision re-eval`;
      else note = "Unchanged answer";
      return { item: orig.item, label: orig.label, originalAnswer: orig.answer, visionAnswer, changed, note };
    });

    const ladder = loadLadderForAsset(projectDir, asset);
    const repairHistory = ladder
      ? ladder.entries.map((entry) => ({
        attemptNo: entry.attemptNo,
        assetId: entry.assetId,
        repairAction: entry.repairAction,
        qcVerdict: entry.qcVerdict,
      }))
      : null;

    const call = ledgerCallById(projectDir, stored?.providerCallId ?? null);
    const marks = character?.marks.map((m) => `${m.description} on own-${m.ownSide} ${m.placement}`).join("; ") ?? "";

    const checklistVersion = stored ? detectExpressionChecklistVersion(stored.report) : EXPRESSION_QC_CHECKLIST_VERSION;
    const pick = (id: string) => visionChecklist.find((row) => row.item === id) ?? null;
    const technicalRows = visionChecklist.filter((row) => TECHNICAL_ITEMS.has(row.item));
    const pfRow = preflightByAsset.get(asset.assetId);

    let v2VisionChecklist: DashboardChecklistRow[] = [];
    const v2Stored = v2ReevalMap.get(asset.assetId);
    if (v2Stored) {
      const v2Display = buildExpressionVisionReevalDisplay(input.store, input.projectId, input.project, asset, v2Stored);
      v2VisionChecklist = enrichRows(v2Display.checklist, input.project, asset);
    }
    const v2TechPass = v2VisionChecklist.filter((r) => TECHNICAL_ITEMS.has(r.item)).every((r) => r.answer === "pass");
    const v2Identity = v2VisionChecklist.find((r) => r.item === "character_identity") ?? null;
    const v2Expression = v2VisionChecklist.find((r) => r.item === "requested_expression_present") ?? null;

    return {
      assetId: asset.assetId,
      characterCode: asset.entityCode,
      characterName: character?.name ?? asset.entityCode,
      expression: asset.view ?? "",
      sha256: asset.sha256,
      imageUrl: `/assets/${asset.assetId}/image.png`,
      originalQc: {
        verdict: placeholder?.verdict ?? "missing",
        sourceFile: existsSync(join(projectDir, "assets", asset.assetId, PLACEHOLDER_QC_FILENAME)) ? "qc.json" : "missing",
        promoted,
        promotionId: promotion?.promotionId ?? null,
        semanticAvailable: null,
      },
      effectiveQcVerdict: effective?.report.verdict ?? asset.qcStatus,
      visionReeval: {
        present: Boolean(stored),
        reevalId: stored?.reevalId ?? null,
        verdict: visionVerdict,
        semanticAvailable,
        technicalAllPass: techPass,
        providerCallId: stored?.providerCallId ?? null,
        providerCallState: call?.state ?? null,
        hashMatch: evalSha ? evalSha === asset.sha256 : false,
      },
      outcome,
      uncertainReason: unc.reason,
      failureHeadline,
      pendingAuthorizedReeval,
      verdictDisagrees: Boolean(placeholder && visionVerdict && placeholder.verdict !== visionVerdict),
      expressionSpec: expressionSpecForReviewer(input.project, asset.entityCode, asset.view ?? ""),
      characterMarks: marks,
      verdictExplanation: buildVerdictExplanation({
        outcome,
        uncertainReason: unc.reason,
        visionRows: visionChecklist,
        visionVerdict: visionVerdict ?? "",
        pendingReeval: pendingAuthorizedReeval,
      }),
      visionChecklist,
      originalChecklist,
      comparison,
      repairHistory,
      provenance: {
        reevalFile: existsSync(reevalPath) ? `expression-vision-reeval/${selectedBatchId}/${asset.assetId}.json` : null,
        placeholderQc: `assets/${asset.assetId}/${PLACEHOLDER_QC_FILENAME}`,
        authoritativeQc: existsSync(authPath) ? `assets/${asset.assetId}/${AUTHORITATIVE_QC_FILENAME}` : null,
      },
      checklistVersion,
      activePipelineVersion: EXPRESSION_QC_CHECKLIST_VERSION,
      semanticSimple: {
        characterIdentity: pick("character_identity") ?? pick("identity_matches_reference"),
        expressionPresent: pick("requested_expression_present") ?? pick("expression_emotion"),
      },
      technicalRows,
      v1Vision: {
        batchId: selectedBatchId,
        checklistVersion,
        verdict: visionVerdict,
        characterIdentity: answerFor(visionChecklist, ["character_identity", "identity_matches_reference"]),
        expressionPresent: answerFor(visionChecklist, ["requested_expression_present", "expression_emotion"]),
        technicalAllPass: techPass,
      },
      v2Simple: {
        status: v2Stored ? "complete" : "not_run",
        batchId: v2SimpleBatchId,
        verdict: v2Stored?.report.verdict ?? null,
        characterIdentity: v2Identity?.answer ?? null,
        expressionPresent: v2Expression?.answer ?? null,
        technicalAllPass: v2Stored ? v2TechPass : null,
        model: v2Stored?.model ?? null,
        evaluatedAt: v2Stored?.createdAt ?? null,
        evidence: {
          characterIdentity: v2Identity?.evidence ?? "",
          expressionPresent: v2Expression?.evidence ?? "",
        },
      },
      localTechnical: pfRow?.localTechnical ?? { allPass: true, fails: [] },
      v2SimpleChecklist: v2VisionChecklist,
    };
  });

  let uncertainCount = cards.filter((c) => c.outcome === "fail_uncertain").length;
  let needsReconcile = cards.filter((c) => c.visionReeval.providerCallState === "needs_reconcile").length;
  const verdictChanged = summaryJson
    ? summaryJson.analysisRows.filter((row) => row.oldVerdict !== row.newVerdict).length
    : cards.filter((c) => c.verdictDisagrees).length;

  const model = reevalMap.size
    ? [...reevalMap.values()][0]!.model
    : null;

  return {
    build: PAGE_BUILD,
    projectId: input.projectId,
    generatedAt: new Date().toISOString(),
    selectedBatchId,
    v1LegacyBatchId: selectedBatchId,
    v2SimpleBatchId,
    v2SimplePreflight: v2Preflight,
    batches,
    summary: {
      batchId: selectedBatchId,
      createdAt: latest?.batchId === selectedBatchId ? latest.createdAt ?? null : batches.find((b) => b.batchId === selectedBatchId)?.createdAt ?? null,
      model,
      evaluated: summaryJson?.evaluated ?? reevalMap.size,
      assetFiles: reevalMap.size,
      complete: reevalMap.size >= 10,
      verdicts: summaryJson?.verdicts ?? {
        pass: cards.filter((c) => c.visionReeval.verdict === "pass").length,
        fail: cards.filter((c) => c.visionReeval.verdict === "fail").length,
        fix: 0,
        needs_person: 0,
      },
      uncertainCount,
      needsReconcileCount: needsReconcile,
      verdictChangedCount: verdictChanged,
      batchCostUsd: sumBatchVisionCost(projectDir, [...new Set(callIds)]),
      provenance: {
        latestBatchPointer: existsSync(latestPath) ? `expression-vision-reeval/latest-batch.json` : "missing",
        batchDir: `expression-vision-reeval/${selectedBatchId}`,
        batchSummaryPath: existsSync(batchSummaryPath) ? `expression-vision-reeval/${selectedBatchId}/batch-summary.json` : null,
        ledgerPath: "provider_calls.json",
      },
    },
    assets: cards,
    dataRoots: { storeRoot: input.store.root, visionProjectDir },
  };
}