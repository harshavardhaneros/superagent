/**
 * Offline audit for TLL full-25 Opus batch: checklist, watermark v1/v2, validation classes, cost reconciliation.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../apps/production/src/config.ts";
import { computeOpusTokenCost } from "../../apps/production/src/qc/claude-code/opus-pricing.ts";
import { buildImageChecklist } from "../../apps/production/src/qc/checklist-v2.ts";
import { analyzeCornerWatermark, cornerWatermarkV1, WATERMARK_DETECTOR_VERSION } from "../../apps/production/src/qc/pixels.ts";
import { qcApprovedReferences } from "../../apps/production/src/qc/tll-canonical-design.ts";
import { measureImage } from "../../apps/production/src/qc/review.ts";
import { technicalChecks } from "../../apps/production/src/qc/technical-v2.ts";
import { resolveTaskQcMetadata } from "../../apps/production/src/qc/task-qc-registry.ts";
import { projectFixtureSchema } from "../../apps/production/src/schemas.ts";
import { FileAssetStore } from "../../apps/production/src/storage/fs-store.ts";
import { decodePng } from "../../apps/production/src/image/png.ts";

const LIVE_BATCH = "tll_full_25_opus_reqc_v2_2026-12-18_live";
const DRY_BATCH = "tll_full_25_opus_reqc_v2_2026-12-18";
const PREP_BATCH = "tll_v2_simple_reqc_live_2026-12-18_prep";
const CAMPAIGN_ID = "tll_repair_campaign_2026-12-18_audit";
const EXPECTED_VERSION: Record<string, string> = {
  character_design: "character_design_v2_simple",
  character_reference_sheet: "reference_view_v2_simple",
  expression_set: "v2_simple",
};
const EXPECTED_SEMANTIC: Record<string, string[]> = {
  character_design: ["character_traits_and_marks", "character_design_consistency"],
  character_reference_sheet: ["character_identity", "requested_view_match"],
  expression_set: ["character_identity", "requested_expression_present"],
};

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const projectDir = store.projectDir(project.projectId);
const campaignDir = join(projectDir, "repair-campaigns", CAMPAIGN_ID);
mkdirSync(campaignDir, { recursive: true });

const dryManifest = JSON.parse(
  readFileSync(join(projectDir, "claude-opus-reqc", DRY_BATCH, "batch-manifest.json"), "utf8"),
) as { evaluations: Array<Record<string, unknown>> };

const liveDir = join(projectDir, "claude-opus-reqc", LIVE_BATCH, "live");
const watermarkIds = [
  "ast_1fec3a06-8271-4556-84d4-f2dfa502a696",
  "ast_071b82de-0812-42e6-b94a-32443c48cb05",
  "ast_251a555c-db75-4bf3-92ce-c37c45712663",
];

type ValidationClass =
  | "confirmed_repairable_failure"
  | "confirmed_non_repairable_failure"
  | "qc_verdict_uncertain"
  | "technical_blocked"
  | "qc_valid_pass";

function classifyValidated(
  deliverableType: string,
  verdict: string | null,
  failItems: string[],
  failConfidence?: number,
): ValidationClass {
  if (verdict === "pass") return "qc_valid_pass";
  if (failItems.some((i) => i === "requested_view_match") && (failConfidence ?? 1) < 0.75) return "qc_verdict_uncertain";
  if (deliverableType === "character_design" && failItems.includes("character_traits_and_marks")) {
    return "confirmed_repairable_failure";
  }
  if (failItems.includes("requested_view_match")) return "confirmed_repairable_failure";
  return verdict === "fail" ? "confirmed_repairable_failure" : "qc_verdict_uncertain";
}

const auditRows = [];
for (const ev of dryManifest.evaluations as Array<{
  assetId: string;
  deliverableType: string;
  stage: string;
  sourceSha256: string;
}>) {
  const asset = store.getAsset(project.projectId, ev.assetId);
  const bytes = store.readBytes(asset);
  const sha = createHash("sha256").update(bytes).digest("hex");
  const meta = resolveTaskQcMetadata(asset.deliverableType);
  const runtimeChecklist = buildImageChecklist({
    deliverableType: asset.deliverableType,
    project,
    entityCode: asset.entityCode,
    expressionId: asset.view,
    referenceView: asset.view,
    references: qcApprovedReferences(store, project.projectId, asset),
  });
  const runtimeSemantic = runtimeChecklist.filter((r) => r.kind !== "technical").map((r) => r.item);
  const livePath = join(liveDir, `${ev.assetId}.json`);
  const live = existsSync(livePath) ? JSON.parse(readFileSync(livePath, "utf8")) : null;
  const persistedVersion = live?.checklistVersion ?? null;
  const opusItems = (live?.answers ?? []).map((a: { item: string }) => a.item);
  const versionMismatch = persistedVersion !== null && persistedVersion !== EXPECTED_VERSION[asset.deliverableType];
  const versionSemanticEquivalent =
    persistedVersion === "character_design_opus_reqc_v1"
    && EXPECTED_VERSION[asset.deliverableType] === "character_design_v2_simple";
  const semanticMatch =
    JSON.stringify([...opusItems].sort()) === JSON.stringify([...(EXPECTED_SEMANTIC[asset.deliverableType] ?? [])].sort())
    || opusItems.length === 0;
  const measured = measureImage(bytes, asset.mimeType);
  const wmV1 = asset.mimeType === "image/png" ? cornerWatermarkV1(decodePng(bytes)) : null;
  const wmV2 = measured.watermark ?? null;
  let prepWmFail = false;
  const prepEval = existsSync(
    join(projectDir, "claude-opus-reqc", PREP_BATCH.replace("_live", "").replace("live", "") + ""),
  );
  void prepEval;

  const cost = live?.cost ? { ...live.cost, reconciliationDeltaUsd: live.cost.reconciliationDeltaUsd ?? null } : null;
  if (live?.usage) {
    const recomputed = computeOpusTokenCost(live.usage);
    if (cost && cost.reconciliationDeltaUsd == null) {
      cost.reconciliationDeltaUsd = recomputed.reconciliationDeltaUsd;
      cost.tokenDerivedTotalUsd = recomputed.tokenDerivedTotalUsd;
    }
  }

  const failAnswers = (live?.answers ?? []).filter((a: { answer: string }) => a.answer === "fail");
  const failItems = failAnswers.map((a: { item: string }) => a.item);
  const failConf = failAnswers.length
    ? Math.min(...failAnswers.map((a: { confidence?: number }) => a.confidence ?? 1))
    : undefined;
  const validated = classifyValidated(asset.deliverableType, live?.verdict ?? null, failItems, failConf);

  auditRows.push({
    assetId: ev.assetId,
    stage: ev.stage,
    deliverableType: asset.deliverableType,
    sha256: sha,
    shaMatchesManifest: sha === ev.sourceSha256,
    expectedChecklist: EXPECTED_VERSION[asset.deliverableType],
    persistedChecklist: persistedVersion,
    runtimeChecklistVersion: meta.checklistVersion,
    runtimeSemanticItems: runtimeSemantic,
    expectedSemantic: EXPECTED_SEMANTIC[asset.deliverableType],
    opusSemanticItems: opusItems,
    checklistVersionLabelMismatch: versionMismatch,
    checklistVersionSemanticEquivalent: versionSemanticEquivalent,
    needsReevaluationForVersionLabel: versionMismatch && !versionSemanticEquivalent,
    semanticItemsMatchSpec: semanticMatch,
    opusReviewed: live?.ok === true,
    opusVerdict: live?.verdict ?? null,
    validatedClassification: validated,
    watermark: watermarkIds.includes(ev.assetId)
      ? { v1: wmV1, v2: wmV2, detectorVersion: WATERMARK_DETECTOR_VERSION, measuredVersion: measured.watermarkDetectorVersion }
      : undefined,
    costReconciliation: cost,
  });
}

const watermarkAudit = watermarkIds.map((id) => {
  const asset = store.getAsset(project.projectId, id);
  const bytes = store.readBytes(asset);
  const decoded = decodePng(bytes);
  return {
    assetId: id,
    sha256: asset.sha256,
    v1: cornerWatermarkV1(decoded),
    v2Analysis: analyzeCornerWatermark(decoded),
    measured: measureImage(bytes, asset.mimeType),
    technical: technicalChecks({ measured: measureImage(bytes, asset.mimeType), aspectRatio: "3:4", sceneMean: null }),
    opusLive: existsSync(join(liveDir, `${id}.json`)),
  };
});

const validatedCounts = auditRows.reduce(
  (acc, row) => {
    acc[row.validatedClassification as string] = (acc[row.validatedClassification as string] ?? 0) + 1;
    return acc;
  },
  {} as Record<string, number>,
);

const payload = {
  campaignId: CAMPAIGN_ID,
  auditedAt: new Date().toISOString(),
  liveBatchId: LIVE_BATCH,
  dryBatchId: DRY_BATCH,
  watermarkAudit,
  validatedCounts,
  auditRows,
};

writeFileSync(join(campaignDir, "qc-verdict-audit.json"), JSON.stringify(payload, null, 2));
console.log(JSON.stringify({ campaignDir, validatedCounts, versionMismatches: auditRows.filter((r) => r.checklistVersionLabelMismatch).length }, null, 2));