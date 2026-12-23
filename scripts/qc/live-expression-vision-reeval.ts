#!/usr/bin/env npx tsx
/**
 * Controlled live Gemini vision re-QC for stored Last Letter expression images.
 * Does NOT modify qc.json, asset qcStatus, or run generation/repair.
 *
 * Preflight (default):
 *   EROS_OUTPUT_ROOT=outputs npx tsx scripts/live-expression-vision-reeval.ts
 *
 * Execute (requires explicit operator phrase):
 *   EROS_OUTPUT_ROOT=outputs EROS_AUTHORIZE_VISION_QC_BATCH="AUTHORIZE PAID VISION QC" \\
 *     npx tsx scripts/live-expression-vision-reeval.ts --execute
 *
 * Subset (e.g. two uncertain assets after mark_side fix):
 *   ... --execute --assets ast_ffbca5fd-ae3c-4730-ae1a-bc824689465f,ast_240b11ee-f2ad-40b7-841f-20f6bbf351c6
 */
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig, ledgerPolicy } from "../../src/config.ts";
import { openCallBook } from "../../src/cost/ledger.ts";
import { projectReport } from "../../src/cost/report.ts";
import { PAID_CONFIRM_PHRASES } from "../../src/review/paid-execution-auth.ts";
import { buildImageChecklist, type ApprovedReference } from "../../src/qc/checklist-v2.ts";
import { EXPRESSION_QC_CHECKLIST_VERSION } from "../../src/qc/expression-checklist.ts";
import { buildExpressionV2ReevalPreflight, V2_SIMPLE_BATCH_POINTER } from "../../src/review/expression-v2-reeval-preflight.ts";
import { classifyReportFailures } from "../../src/qc/failure-classification.ts";
import { assessStoredImage } from "../../src/qc/enforce.ts";
import { QC_VISION_MODEL } from "../../src/qc/gemini-reviewer.ts";
import { createWorkflowVisionReviewer } from "../../src/qc/workflow-vision-reviewer.ts";
import { projectFixtureSchema, type QcReport } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";

const LEGACY_CHECKLIST_ITEMS = new Set([
  "expression_match",
  "mouth_and_brow",
  "framing",
  "gaze_direction",
  "person_count",
  "costume_for_day",
  "required_props",
]);

const projectId = process.env.EROS_PROJECT_ID ?? "THE_LAST_LETTER";
const outputRoot = process.env.EROS_OUTPUT_ROOT ?? "outputs";
const fixturePath = process.argv.includes("--fixture")
  ? process.argv[process.argv.indexOf("--fixture") + 1]!
  : "fixtures/the-last-letter/project.json";
const execute = process.argv.includes("--execute");

function selectedAssetIds(): Set<string> | null {
  const idx = process.argv.indexOf("--assets");
  if (idx < 0) return null;
  const raw = process.argv[idx + 1];
  if (!raw) throw new Error("--assets requires comma-separated asset IDs");
  return new Set(raw.split(",").map((part) => part.trim()).filter(Boolean));
}

function approvedReferences(store: FileAssetStore, pid: string, asset: ReturnType<FileAssetStore["listAssets"]>[number], project: ReturnType<typeof projectFixtureSchema.parse>): ApprovedReference[] {
  const g1Only = project.lookDevApprovalGate === "g1_only";
  return (asset.referenceAssetIds ?? []).map((id) => {
    const ref = store.getAsset(pid, id);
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

function listExpressionAssets(store: FileAssetStore, pid: string) {
  const filter = selectedAssetIds();
  const all = store
    .listAssets(pid)
    .filter((asset) => asset.deliverableType === "expression_set" && asset.lineage === "current")
    .sort((left, right) => left.entityCode.localeCompare(right.entityCode) || (left.view ?? "").localeCompare(right.view ?? ""));
  return filter ? all.filter((asset) => filter.has(asset.assetId)) : all;
}

function preflight(store: FileAssetStore, project: ReturnType<typeof projectFixtureSchema.parse>) {
  const subset = selectedAssetIds();
  const built = buildExpressionV2ReevalPreflight({ store, project, projectId, v1BatchId: "evq_2026-12-16T10-23-24-158Z_3a79de19" });
  const blockers = [...built.blockers];
  if (subset) {
    const assets = listExpressionAssets(store, projectId);
    if (assets.length !== subset.size) blockers.push(`--assets filter matched ${assets.length} of ${subset.size} requested ids.`);
  }
  return {
    ...built,
    visionCallCount: subset ? listExpressionAssets(store, projectId).length : built.visionCallCount,
    blockers,
    ready: blockers.length === 0 && built.assets.length > 0 && (subset ? true : built.assets.length === 10),
  };
}

async function runBatch(store: FileAssetStore, project: ReturnType<typeof projectFixtureSchema.parse>) {
  const phrase = process.env.EROS_AUTHORIZE_VISION_QC_BATCH?.trim() ?? "";
  if (phrase !== PAID_CONFIRM_PHRASES.vision_qc) {
    throw new Error(`Set EROS_AUTHORIZE_VISION_QC_BATCH exactly to: ${PAID_CONFIRM_PHRASES.vision_qc}`);
  }
  const config = loadConfig();
  if (!config.apiKey) throw new Error("GEMINI_API_KEY (or pipeline API key) is missing; cannot call vision.");
  const pf = preflight(store, project);
  if (!pf.ready) throw new Error(`Preflight blocked: ${pf.blockers.join("; ")}`);

  const ledgerPath = join(store.projectDir(projectId), "provider_calls.json");
  const ledgerState = JSON.parse(readFileSync(ledgerPath, "utf8"));
  const budget = ledgerPolicy(config, projectId);
  const book = openCallBook(outputRoot, projectId, budget);
  const reviewer = createWorkflowVisionReviewer(store, projectId, {
    apiKey: config.apiKey,
    apiBase: config.apiBase,
    authorized: true,
    visionModel: config.visionModel || QC_VISION_MODEL,
    ledger: book,
  });

  const batchId = `evq_${new Date().toISOString().replace(/[:.]/g, "-")}_${randomUUID().slice(0, 8)}`;
  const outDir = join(store.projectDir(projectId), "expression-vision-reeval", batchId);
  mkdirSync(outDir, { recursive: true });

  const analysisRows: Array<Record<string, unknown>> = [];

  for (const [index, asset] of listExpressionAssets(store, projectId).entries()) {
    const bytes = store.readBytes(asset);
    const references = approvedReferences(store, projectId, asset, project);
    const referenceBytes = references.map((ref) => ({
      assetId: ref.assetId,
      bytes: store.readBytes(store.getAsset(projectId, ref.assetId)),
      purpose: `approved ${ref.view ?? "view"} sheet reference`,
    }));
    const checklist = buildImageChecklist({
      deliverableType: "expression_set",
      project,
      entityCode: asset.entityCode,
      expressionId: asset.view,
      references,
    });
    const promptPath = join(store.projectDir(projectId), "assets", asset.assetId, "prompt.txt");
    const generationPrompt = existsSync(promptPath) ? readFileSync(promptPath, "utf8") : "";
    const qcPath = join(store.projectDir(projectId), "assets", asset.assetId, "qc.json");
    const oldReport = existsSync(qcPath) ? (JSON.parse(readFileSync(qcPath, "utf8")) as QcReport) : null;
    const oldEvalPath = join(store.projectDir(projectId), "qc-evaluations", `${asset.assetId}.json`);
    const oldEvaluation = existsSync(oldEvalPath) ? JSON.parse(readFileSync(oldEvalPath, "utf8")) : null;

    const reviewed = await reviewer({
      checklist,
      images: [bytes, ...referenceBytes.map((item) => item.bytes)],
      expressionId: asset.view,
      project,
      deliverableType: "expression_set",
      asset,
      references,
      forbiddenText: generationPrompt,
      referenceBytes,
      aspectRatio: project.filmStyle.portraitAspectRatio ?? "3:4",
    });

    const assessed = assessStoredImage({
      asset,
      bytes,
      project,
      aspectRatio: project.filmStyle.portraitAspectRatio ?? "3:4",
      expressionId: asset.view,
      references,
      generationPrompt,
      semanticAnswers: reviewed.answers,
      semanticRuntimeReady: reviewed.runtimeReady === true,
    });

    const reevalId = `reeval_${createHash("sha256").update(`${batchId}:${asset.assetId}:${asset.sha256}`).digest("hex").slice(0, 24)}`;
    const record = {
      reevalId,
      batchId,
      createdAt: new Date().toISOString(),
      assetId: asset.assetId,
      character: asset.entityCode,
      expression: asset.view,
      packetId: assessed.evaluation.packetId,
      providerCallId: reviewed.visionProviderCallId ?? null,
      model: config.visionModel || QC_VISION_MODEL,
      report: assessed.report,
      evaluation: {
        ...assessed.evaluation,
        visionProviderCallId: reviewed.visionProviderCallId,
        reevalId,
        supersedesPacketId: oldEvaluation?.packetId ?? null,
        note: "Non-authoritative for asset manifest until operator promotes; qc.json preserved.",
      },
      checklistFingerprint: assessed.evaluation.packetId,
      oldQcPreserved: {
        qcJsonPath: qcPath,
        verdict: oldReport?.verdict ?? null,
        evaluationPacketId: oldEvaluation?.packetId ?? null,
      },
    };
    writeFileSync(join(outDir, `${asset.assetId}.json`), JSON.stringify(record, null, 2));

    const oldFails = oldReport?.answers.filter((row) => row.answer === "fail").map((row) => row.item) ?? [];
    const newFails = assessed.report.answers.filter((row) => row.answer === "fail").map((row) => row.item);
    const removedLegacy = oldReport?.answers.filter((row) => row.answer === "fail" && LEGACY_CHECKLIST_ITEMS.has(row.item)) ?? [];
    analysisRows.push({
      assetId: asset.assetId,
      character: asset.entityCode === "CHAR_KAVYA" ? "Kavya" : "Arjun",
      intendedExpression: asset.view,
      oldVerdict: oldReport?.verdict ?? "missing",
      newVerdict: assessed.report.verdict,
      oldFailureItems: oldFails,
      newFailureItems: newFails,
      legacyFailuresRemoved: removedLegacy.map((row) => row.item),
      checklistAccuracy: LEGACY_CHECKLIST_ITEMS.has("framing") ? "dynamic expression checklist only" : "no legacy wide-shot items in packet",
      evidenceSample: assessed.report.answers.filter((row) => row.answer === "fail" || row.answer === "not_visible").slice(0, 3).map((row) => `${row.item}: ${row.evidence}`),
      verdictChange:
        oldReport?.verdict === assessed.report.verdict
          ? "unchanged overall"
          : `was ${oldReport?.verdict ?? "missing"} → now ${assessed.report.verdict}`,
      providerCallId: reviewed.visionProviderCallId,
    });
  }

  const afterLedger = projectReport(book, projectId);
  const summary = {
    batchId,
    projectId,
    evaluated: analysisRows.length,
    verdicts: {
      pass: analysisRows.filter((row) => row.newVerdict === "pass").length,
      fix: analysisRows.filter((row) => row.newVerdict === "fix").length,
      fail: analysisRows.filter((row) => row.newVerdict === "fail").length,
      needs_person: analysisRows.filter((row) => row.newVerdict === "needs_person").length,
    },
    ledgerAfter: {
      remainingUsd: afterLedger.remainingUsd,
      projectSpendUsd: afterLedger.projectSpendUsd,
      calls: afterLedger.calls,
    },
    analysisRows,
  };
  const summaryWithVersion = { ...summary, checklistVersion: EXPRESSION_QC_CHECKLIST_VERSION };
  writeFileSync(join(outDir, "batch-summary.json"), JSON.stringify(summaryWithVersion, null, 2));
  writeFileSync(
    join(store.projectDir(projectId), V2_SIMPLE_BATCH_POINTER),
    JSON.stringify({ batchId, outDir, createdAt: new Date().toISOString(), checklistVersion: EXPRESSION_QC_CHECKLIST_VERSION }, null, 2),
  );
  return summaryWithVersion;
}

const project = projectFixtureSchema.parse(JSON.parse(readFileSync(fixturePath, "utf8")));
const store = new FileAssetStore(join(outputRoot));

if (execute) {
  const summary = await runBatch(store, project);
  console.log(JSON.stringify({ status: "completed", batchId: summary.batchId, outDir: join(store.projectDir(projectId), "expression-vision-reeval", summary.batchId), ...summary.verdicts }, null, 2));
} else {
  const pf = preflight(store, project);
  const preflightPath = join(store.projectDir(projectId), "expression-vision-reeval-v2-simple-preflight.json");
  mkdirSync(join(store.projectDir(projectId)), { recursive: true });
  writeFileSync(preflightPath, JSON.stringify(pf, null, 2));
  console.log(JSON.stringify({ mode: "preflight", preflightPath, ...pf }, null, 2));
  if (!pf.ready) process.exit(1);
}