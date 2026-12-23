import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { buildImageChecklist } from "../qc/checklist-v2.ts";
import { detectExpressionChecklistVersion, EXPRESSION_QC_CHECKLIST_VERSION, EXPRESSION_QC_CHECKLIST_VERSION_LEGACY } from "../qc/expression-checklist.ts";
import { V2_SIMPLE_BATCH_POINTER } from "./expression-v2-reeval-preflight.ts";
import type { AssetRecord, ProjectFixture, QcReport } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { erosPaths } from "../paths.ts";

export interface ExpressionVisionReevalRow {
  item: string;
  label: string;
  expected: string;
  mustPass: boolean;
  checkable: boolean;
  answer: string;
  evidence: string;
  source: string;
  /** Plain-language gap when answer is fail or blocking not_visible */
  gap?: string;
}

export interface ExpressionVisionReevalDisplay {
  batchId: string;
  reevalId: string;
  createdAt: string;
  model: string;
  providerCallId: string | null;
  checklistVersion: string;
  authoritativeVerdict: string;
  reevalVerdict: string;
  summary: string;
  uncertainPipeline: boolean;
  failedMandatory: ExpressionVisionReevalRow[];
  checklist: ExpressionVisionReevalRow[];
}

const ITEM_LABELS: Record<string, string> = {
  character_identity: "Character identity",
  requested_expression_present: "Requested expression present",
  expression_emotion: "Assigned emotion",
  expression_brows: "Brows (expression spec)",
  expression_eyes: "Eyes (expression spec)",
  expression_mouth: "Mouth (expression spec)",
  expression_framing: "Expression framing",
  expression_gaze: "Gaze / head direction",
  mark_side: "Identifying mark own-side",
  identity_matches_reference: "Identity vs reference",
  age_appearance: "Age appearance",
  skin_tone: "Skin tone",
  hair_style: "Hair",
  eye_colour: "Eye colour",
  body_proportions: "Build",
  image_readable: "Image readable",
  aspect_ratio: "Aspect ratio",
  not_blank: "Not blank",
  no_unwanted_text: "No unwanted text",
  no_watermark: "No watermark",
};

export interface StoredExpressionVisionReeval {
  reevalId: string;
  batchId: string;
  createdAt: string;
  assetId: string;
  model: string;
  providerCallId: string | null;
  report: QcReport;
  oldQcPreserved?: { verdict: string | null };
}

/** Prefer the review store project dir; fall back to repo `outputs/<projectId>` when the batch lives there. */
export function resolveExpressionVisionReevalProjectDir(storeRoot: string, projectId: string): string {
  const primary = join(storeRoot, projectId);
  if (existsSync(join(primary, "expression-vision-reeval", "latest-batch.json"))) return primary;
  const repoOutputs = join(erosPaths().outputRoot, projectId);
  if (repoOutputs !== primary && existsSync(join(repoOutputs, "expression-vision-reeval", "latest-batch.json"))) return repoOutputs;
  return primary;
}

export function buildExpressionChecklistRows(
  store: FileAssetStore,
  projectId: string,
  project: ProjectFixture,
  asset: AssetRecord,
  report: QcReport | undefined,
): ExpressionVisionReevalRow[] {
  const references = (asset.referenceAssetIds ?? []).map((assetId) => {
    const reference = store.getAsset(projectId, assetId);
    return {
      assetId,
      sha256: reference.sha256,
      role: "character_identity" as const,
      approved: project.lookDevApprovalGate === "g1_only" ? reference.lineage === "current" : reference.approval.state === "approved",
      lineage: reference.lineage,
      deliverableType: reference.deliverableType,
      view: reference.view,
    };
  });
  const specChecklist = buildImageChecklist({
    deliverableType: "expression_set",
    project,
    entityCode: asset.entityCode,
    expressionId: asset.view,
    references,
  });
  const byItem = new Map((report?.answers ?? []).map((row) => [row.item, row]));
  const checklistVersion = report ? detectExpressionChecklistVersion(report) : undefined;
  const specByItem = new Map(specChecklist.map((row) => [row.item, row]));

  const itemOrder =
    checklistVersion === EXPRESSION_QC_CHECKLIST_VERSION_LEGACY && report
      ? [
          ...specChecklist.map((row) => row.item),
          ...report.answers.map((row) => row.item).filter((id, index, all) => all.indexOf(id) === index && !specByItem.has(id)),
        ]
      : specChecklist.map((row) => row.item);

  return itemOrder.map((itemId) => {
    const row = specByItem.get(itemId);
    const answer = byItem.get(itemId);
    const ans = answer?.answer ?? (row?.checkable ? "missing" : "n/a");
    const evidence = answer?.evidence ?? (row?.checkable ? "No answer in stored qc.json." : row?.unavailableReason ?? "Not applicable for this asset.");
    const label = ITEM_LABELS[itemId] ?? row?.description ?? itemId;
    const expected =
      row?.expected
      ?? (checklistVersion === EXPRESSION_QC_CHECKLIST_VERSION_LEGACY
        ? "Historical v1_detailed checklist item (stored vision re-evaluation)."
        : itemId);
    const mustPass = answer?.mustPass ?? row?.mustPass ?? false;
    const checkable = row?.checkable ?? Boolean(answer);
    let gap: string | undefined;
    if (mustPass && checkable && ans === "fail") {
      gap = `Required “${expected}”. Observed: ${evidence}`;
    } else if (mustPass && checkable && (ans === "not_visible" || ans === "missing")) {
      gap = `Could not verify “${expected}”. ${evidence}`;
    }
    return {
      item: itemId,
      label,
      expected,
      mustPass,
      checkable,
      answer: ans,
      evidence,
      source: answer?.source ?? (row?.kind === "technical" ? "deterministic" : "visual"),
      gap,
    };
  });
}

export function summarizeExpressionChecklistFailure(rows: ExpressionVisionReevalRow[], verdict: string): string {
  const failedMandatory = rows.filter((row) => row.gap && row.answer === "fail");
  const blocking = rows.filter((row) => row.mustPass && row.checkable && (row.answer === "not_visible" || row.answer === "missing"));
  if (failedMandatory.length) {
    return `QC failed because: ${failedMandatory.map((row) => `${row.label} — ${row.gap}`).join(" ")}`;
  }
  if (blocking.length) {
    return `QC unresolved on required checks: ${blocking.map((row) => row.label).join(", ")}. ${blocking[0]?.evidence ?? ""}`;
  }
  if (verdict === "pass") return "Mandatory applicable checks passed per stored qc.json.";
  return `Stored QC verdict ${verdict}. See checklist below.`;
}

function loadReevalMapForBatchDir(batchDir: string): Map<string, StoredExpressionVisionReeval> | null {
  if (!existsSync(batchDir)) return null;
  const map = new Map<string, StoredExpressionVisionReeval>();
  for (const name of readdirSync(batchDir)) {
    if (!name.startsWith("ast_") || !name.endsWith(".json")) continue;
    const body = JSON.parse(readFileSync(join(batchDir, name), "utf8")) as StoredExpressionVisionReeval;
    map.set(body.assetId, body);
  }
  return map.size ? map : null;
}

export function loadExpressionVisionReevalByAsset(projectDir: string): Map<string, StoredExpressionVisionReeval> | null {
  const latestPath = join(projectDir, "expression-vision-reeval", "latest-batch.json");
  if (!existsSync(latestPath)) return null;
  const latest = JSON.parse(readFileSync(latestPath, "utf8")) as { batchId: string };
  return loadReevalMapForBatchDir(join(projectDir, "expression-vision-reeval", latest.batchId));
}

export function loadExpressionV2SimpleReevalByAsset(projectDir: string): Map<string, StoredExpressionVisionReeval> | null {
  const pointer = join(projectDir, V2_SIMPLE_BATCH_POINTER);
  if (!existsSync(pointer)) return null;
  const latest = JSON.parse(readFileSync(pointer, "utf8")) as { batchId: string };
  return loadReevalMapForBatchDir(join(projectDir, "expression-vision-reeval", latest.batchId));
}

export function buildExpressionVisionReevalDisplay(
  store: FileAssetStore,
  projectId: string,
  project: ProjectFixture,
  asset: AssetRecord,
  stored: StoredExpressionVisionReeval,
): ExpressionVisionReevalDisplay {
  const references = (asset.referenceAssetIds ?? []).map((assetId) => {
    const reference = store.getAsset(projectId, assetId);
    return {
      assetId,
      sha256: reference.sha256,
      role: "character_identity" as const,
      approved: project.lookDevApprovalGate === "g1_only" ? reference.lineage === "current" : reference.approval.state === "approved",
      lineage: reference.lineage,
      deliverableType: reference.deliverableType,
      view: reference.view,
    };
  });
  const checklist = buildExpressionChecklistRows(store, projectId, project, asset, stored.report);
  const failedMandatory = checklist.filter((row) => row.gap && row.answer === "fail");
  const blockingNotVisible = checklist.filter((row) => row.mustPass && row.checkable && row.answer === "not_visible");
  const uncertainPipeline = blockingNotVisible.some((row) => row.evidence.includes("Vision reviewer execution failed"));
  const authPath = join(store.projectDir(projectId), "assets", asset.assetId, "qc.json");
  const authoritativeVerdict = existsSync(authPath)
    ? (JSON.parse(readFileSync(authPath, "utf8")) as QcReport).verdict
    : asset.qcStatus;

  const checklistVersion = stored.report.checklistVersion ?? detectExpressionChecklistVersion(stored.report);

  let summary: string;
  if (checklistVersion === EXPRESSION_QC_CHECKLIST_VERSION) {
    summary =
      stored.report.verdict === "pass"
        ? "v2_simple pass: character identity and requested expression both satisfied; technical CPU checks passed. This is a non-authoritative vision re-eval — qc.json on disk is unchanged."
        : `v2_simple verdict ${stored.report.verdict}. See character_identity and requested_expression_present below. qc.json on disk remains ${authoritativeVerdict}.`;
  } else if (stored.report.verdict === "pass") {
    summary = "All mandatory applicable checks passed under the v1_detailed expression checklist. Stored qc.json is unchanged until you promote this evaluation.";
  } else if (uncertainPipeline) {
    summary =
      "Verdict is fail mainly because the vision response could not be fully validated (often mark_side evidence format). Expression-specific items may not have been scored — fix mark_side contract and re-run vision QC for a fair mouth/emotion judgement.";
  } else if (failedMandatory.length) {
    summary = `Failed because: ${failedMandatory.map((row) => `${row.label} — ${row.gap}`).join(" ")}`;
  } else if (blockingNotVisible.length) {
    summary = `Unresolved (not_visible) on required checks: ${blockingNotVisible.map((row) => row.label).join(", ")}. ${blockingNotVisible[0]?.evidence ?? ""}`;
  } else {
    summary = `Overall verdict ${stored.report.verdict}. See checklist below. Historical qc.json remains ${authoritativeVerdict}.`;
  }

  return {
    batchId: stored.batchId,
    reevalId: stored.reevalId,
    createdAt: stored.createdAt,
    model: stored.model,
    providerCallId: stored.providerCallId,
    checklistVersion,
    authoritativeVerdict,
    reevalVerdict: stored.report.verdict,
    summary,
    uncertainPipeline,
    failedMandatory,
    checklist,
  };
}

export function loadExpressionVisionBatchMeta(projectDir: string): { batchId: string; createdAt: string; model: string; verdicts: { pass: number; fail: number } } | null {
  const latestPath = join(projectDir, "expression-vision-reeval", "latest-batch.json");
  if (!existsSync(latestPath)) return null;
  const latest = JSON.parse(readFileSync(latestPath, "utf8")) as { batchId: string; createdAt: string };
  const summaryPath = join(projectDir, "expression-vision-reeval", latest.batchId, "batch-summary.json");
  if (!existsSync(summaryPath)) return null;
  const summary = JSON.parse(readFileSync(summaryPath, "utf8")) as { verdicts: { pass: number; fail: number } };
  const sample = readdirSync(join(projectDir, "expression-vision-reeval", latest.batchId)).find((name) => name.startsWith("ast_"));
  const model = sample
    ? (JSON.parse(readFileSync(join(projectDir, "expression-vision-reeval", latest.batchId, sample), "utf8")) as { model: string }).model
  : "gemini-3.1-pro-preview";
  return { batchId: latest.batchId, createdAt: latest.createdAt, model, verdicts: summary.verdicts };
}

export function loadExpressionV2SimpleBatchMeta(projectDir: string): {
  batchId: string;
  createdAt: string;
  model: string;
  checklistVersion: string;
  verdicts: { pass: number; fail: number; needs_person: number };
} | null {
  const pointer = join(projectDir, V2_SIMPLE_BATCH_POINTER);
  if (!existsSync(pointer)) return null;
  const latest = JSON.parse(readFileSync(pointer, "utf8")) as { batchId: string; createdAt: string; checklistVersion?: string };
  const summaryPath = join(projectDir, "expression-vision-reeval", latest.batchId, "batch-summary.json");
  if (!existsSync(summaryPath)) return null;
  const summary = JSON.parse(readFileSync(summaryPath, "utf8")) as {
    verdicts: { pass: number; fail: number; needs_person?: number };
    checklistVersion?: string;
  };
  const sample = readdirSync(join(projectDir, "expression-vision-reeval", latest.batchId)).find((name) => name.startsWith("ast_"));
  const model = sample
    ? (JSON.parse(readFileSync(join(projectDir, "expression-vision-reeval", latest.batchId, sample), "utf8")) as { model: string }).model
    : "gemini-3.1-pro-preview";
  return {
    batchId: latest.batchId,
    createdAt: latest.createdAt,
    model,
    checklistVersion: summary.checklistVersion ?? latest.checklistVersion ?? EXPRESSION_QC_CHECKLIST_VERSION,
    verdicts: { pass: summary.verdicts.pass, fail: summary.verdicts.fail, needs_person: summary.verdicts.needs_person ?? 0 },
  };
}

export function expressionVisionBatchBanner(
  batchId: string,
  createdAt: string,
  model: string,
  counts: { pass: number; fail: number },
): string {
  return `Historical v1_detailed vision batch <code>${batchId}</code> (${createdAt.slice(0, 19)}Z, ${model}): ${counts.pass} pass, ${counts.fail} fail. See <a href="/the-last-letter/expression-qc">Expression QC dashboard</a> for v1 vs v2 comparison. Authoritative qc.json unchanged.`;
}

export function expressionV2SimpleBatchBanner(meta: ReturnType<typeof loadExpressionV2SimpleBatchMeta>): string {
  if (!meta) return "";
  return `Latest <strong>${escapeHtml(meta.checklistVersion)}</strong> vision re-eval <code>${escapeHtml(meta.batchId)}</code> (${meta.createdAt.slice(0, 19)}Z, ${escapeHtml(meta.model)}): <strong>${meta.verdicts.pass}</strong> pass, ${meta.verdicts.fail} fail. Each expression card below lists <strong>character identity</strong>, <strong>requested expression</strong>, and technical checks used. Not authoritative qc.json. <a href="/the-last-letter/expression-qc">Full dashboard</a>.`;
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}