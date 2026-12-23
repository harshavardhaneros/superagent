import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { projectFixtureSchema, type ProjectFixture } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { loadProjectLookDevDashboardSummary } from "./blue-hour-dashboard-data.ts";
import { effectiveCorrectionByAsset } from "../qc/effective-qc-correction.ts";
import { labelledFaceCropsFromTarget } from "../qc/face-crops.ts";

export const TLL_V2_REQC_DASHBOARD_BUILD = "2026-12-18-tll-production";

function loadOptionalProjectDashboard(store: FileAssetStore, fixturePath: string) {
  try {
    const project = projectFixtureSchema.parse(JSON.parse(readFileSync(fixturePath, "utf8")));
    return loadProjectLookDevDashboardSummary(store, project);
  } catch {
    return undefined;
  }
}

export interface TllV2ReqcRow {
  assetId: string;
  characterName: string;
  entityCode: string;
  stage: string;
  deliverableType: string;
  checklistVersion: string | null;
  targetSha256: string;
  referenceHashes: Record<string, string>;
  eligibility: "eligible" | "excluded";
  exclusionReason: string | null;
  reviewStatus: "pending" | "reviewed" | "excluded";
  verdict: string | null;
  workflowState: string | null;
  submissionId: string | null;
  recordedAt: string | null;
  answers: Array<{ item: string; answer: string; evidence: string; confidence?: number }>;
  technicalResults: Array<{ item: string; result: string; evidence?: string }>;
  failureNotes: string | null;
  validatedClassification: string | null;
  independentVerdict: string | null;
  auditExplanation: string | null;
  repairFeedback: string | null;
  opusFailureJustified: boolean | null;
  checklistVersionLabelMismatch: boolean;
  opusBatchVerdict: string | null;
  liveCostUsd: number | null;
  tokenUsage: {
    input: number | null;
    output: number | null;
    cacheRead: number | null;
    cacheCreation: number | null;
    usageSource: string | null;
  } | null;
  costBreakdown: {
    inputCostUsd: number;
    outputCostUsd: number;
    cacheReadCostUsd: number;
    cacheCreationCostUsd: number;
    totalActualUsd: number;
    usageSource: string;
  } | null;
  targetImageUrl: string;
  referenceImageUrls: Array<{ assetId: string; label: string; url: string }>;
  faceCropUrls: Array<{ label: string; url: string }>;
  repairSmoke?: {
    childAssetId: string | null;
    childImageUrl: string | null;
    repairStatus: string | null;
    generationCostUsd: number | null;
    postRepairQcCostUsd: number | null;
    totalLifecycleCostUsd: number | null;
    postRepairVerdict: string | null;
  } | null;
  productionReqcVerdict?: string | null;
  adjudicatedVerdict?: string | null;
  effectiveVerdict?: string | null;
  humanReviewRequired?: boolean;
  currentAcceptedAssetId?: string | null;
  productionReqcAnswers?: TllV2ReqcRow["answers"];
}

export interface TllV2ReqcDashboardPayload {
  build: string;
  projectId: string;
  dryManifestBatchId: string;
  liveBatchId: string;
  model: string;
  executedAt: string | null;
  historicalLiveBatchId: string | null;
  canonicalApprovedDesign: Record<string, { assetId: string; sha256: string }> | null;
  sections: {
    character_design: TllV2ReqcRow[];
    reference_views: TllV2ReqcRow[];
    expression_sets: TllV2ReqcRow[];
  };
  summary: {
    totalAssets: number;
    eligibleTotal: number;
    excludedTotal: number;
    reviewed: number;
    pass: number;
    fail: number;
    needsPerson: number;
    pending: number;
    totalCostUsd: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    totalCacheReadTokens: number;
    totalCacheCreationTokens: number;
    aggregateInputCostUsd: number;
    aggregateOutputCostUsd: number;
    aggregateCacheReadCostUsd: number;
    aggregateCacheCreationCostUsd: number;
    auditPass: number;
    auditFail: number;
    auditUncertain: number;
    groupA: number;
    groupB: number;
    groupC: number;
    groupD: number;
  };
  eligible: TllV2ReqcRow[];
  excluded: TllV2ReqcRow[];
  blueHour?: ReturnType<typeof loadProjectLookDevDashboardSummary>;
  prj1147?: ReturnType<typeof loadProjectLookDevDashboardSummary>;
}

function characterName(project: ProjectFixture, code: string): string {
  return project.characters.find((c) => c.code === code)?.name ?? code;
}

function loadLiveByAsset(liveDir: string): Map<string, {
  ok: boolean;
  costUsd: number | null;
  verdict?: string;
  workflowState?: string;
  answers?: TllV2ReqcRow["answers"];
  technical?: TllV2ReqcRow["technicalResults"];
  submissionId?: string;
  error?: string;
  tokens?: TllV2ReqcRow["tokenUsage"];
  costBreakdown?: TllV2ReqcRow["costBreakdown"];
}> {
  const map = new Map();
  if (!existsSync(liveDir)) return map;
  for (const name of readdirSync(liveDir).filter((f) => f.endsWith(".json"))) {
    const body = JSON.parse(readFileSync(join(liveDir, name), "utf8")) as Record<string, unknown>;
    const assetId = String(body.assetId ?? "");
    if (!assetId.startsWith("ast_")) continue;
    const result = body.result as Record<string, unknown> | undefined;
    const usage = (body.usage ?? result?.usage) as {
      providerReportedCostUsd?: number;
      inputTokens?: number | null;
      outputTokens?: number | null;
      cacheReadInputTokens?: number | null;
      cacheCreationInputTokens?: number | null;
      costSource?: string;
    } | undefined;
    const tokensBody = body.tokens as Record<string, number | null> | undefined;
    const costBody = body.cost as TllV2ReqcRow["costBreakdown"] | undefined;
    map.set(assetId, {
      ok: body.ok === true || result?.ok === true,
      costUsd: costBody?.totalActualUsd ?? usage?.providerReportedCostUsd ?? null,
      verdict: (body.verdict ?? result?.verdict) as string | undefined,
      workflowState: (body.workflowState ?? result?.workflowState) as string | undefined,
      answers: (body.answers ?? result?.answers) as TllV2ReqcRow["answers"],
      technical: (body.technicalResults ?? result?.technicalResults) as TllV2ReqcRow["technicalResults"],
      submissionId: (body.submissionId ?? result?.submissionId) as string | undefined,
      error: (body.blocker ?? body.error) as string | undefined,
      tokens: tokensBody
        ? {
            input: tokensBody.input ?? usage?.inputTokens ?? null,
            output: tokensBody.output ?? usage?.outputTokens ?? null,
            cacheRead: tokensBody.cacheRead ?? usage?.cacheReadInputTokens ?? null,
            cacheCreation: tokensBody.cacheCreation ?? usage?.cacheCreationInputTokens ?? null,
            usageSource: String(body.usageSource ?? usage?.costSource ?? ""),
          }
        : null,
      costBreakdown: costBody ?? null,
    });
  }
  return map;
}

export function loadTllV2ReqcDashboardData(input: {
  store: FileAssetStore;
  project: ProjectFixture;
  dryManifestPath: string;
  liveBatchId: string;
}): TllV2ReqcDashboardPayload {
  const manifest = JSON.parse(readFileSync(input.dryManifestPath, "utf8")) as {
    batchId: string;
    projectId: string;
    canonicalApprovedDesign?: Record<string, { assetId: string; sha256: string }>;
    evaluations: Array<{
      assetId: string;
      characterCode: string;
      characterName: string;
      stage: string;
      deliverableType: string;
      checklistVersion: string;
      sourceSha256: string;
      referenceSha256: Record<string, string>;
      dryRunReady: boolean;
      status: string;
      statusReason: string;
      technicalHardFailures: string[];
    }>;
  };
  const projectId = input.project.projectId;
  const projectDir = input.store.projectDir(projectId);
  const overlayPath = join(projectDir, "repair-campaigns", "tll_repair_campaign_2026-12-18_audit", "dashboard-audit-overlay.json");
  const auditPath = join(projectDir, "repair-campaigns", "tll_repair_campaign_2026-12-18_audit", "qc-verdict-audit.json");
  type AuditOverlay = {
    summary?: { independent?: { pass: number; fail: number; uncertain: number }; repairEligibilityGroups?: Record<string, number> };
    assets?: Array<{
      assetId: string;
      validatedClassification: string;
      independentVerdict: string;
      auditExplanation: string;
      repairFeedback: string | null;
      opusFailureJustified: boolean | null;
      originalOpusVerdict: string;
    }>;
  };
  const auditByAsset = new Map<string, AuditOverlay["assets"] extends Array<infer R> ? R : never>();
  let auditSummary: AuditOverlay["summary"] = undefined;
  if (existsSync(overlayPath)) {
    const overlay = JSON.parse(readFileSync(overlayPath, "utf8")) as AuditOverlay;
    auditSummary = overlay.summary;
    for (const row of overlay.assets ?? []) auditByAsset.set(row.assetId, row);
  } else if (existsSync(auditPath)) {
    const audit = JSON.parse(readFileSync(auditPath, "utf8")) as { auditRows: Array<{ assetId: string; validatedClassification: string; checklistVersionLabelMismatch: boolean; opusVerdict: string | null }> };
    for (const row of audit.auditRows) {
      auditByAsset.set(row.assetId, {
        assetId: row.assetId,
        validatedClassification: row.validatedClassification,
        independentVerdict: row.opusVerdict ?? "",
        auditExplanation: "",
        repairFeedback: null,
        opusFailureJustified: null,
        originalOpusVerdict: row.opusVerdict ?? "",
      });
    }
  }
  const scarRepairPath = join(projectDir, "repair-campaigns", "tll_repair_campaign_2026-12-18_audit", "repairs", "kavya-scar-smoke-result.json");
  const scarRepair = existsSync(scarRepairPath)
    ? JSON.parse(readFileSync(scarRepairPath, "utf8")) as {
        parentAssetId: string;
        childAssetId?: string;
        repairStatus?: string;
        generationCostUsd?: number | null;
        postRepairQc?: { cost?: { totalActualUsd?: number }; verdict?: string | null };
        totalLifecycleCostUsd?: number;
      }
    : null;

  const labelMismatchByAsset = new Map<string, boolean>();
  if (existsSync(auditPath)) {
    const audit = JSON.parse(readFileSync(auditPath, "utf8")) as { auditRows: Array<{ assetId: string; checklistVersionLabelMismatch: boolean }> };
    for (const row of audit.auditRows) labelMismatchByAsset.set(row.assetId, row.checklistVersionLabelMismatch);
  }
  const liveDir = join(projectDir, "claude-opus-reqc", input.liveBatchId, "live");
  const liveByAsset = loadLiveByAsset(liveDir);
  const prodConfigPath = join(projectDir, "production-executions", "tll_production_2026-12-18", "dashboard-config.json");
  const prodBatchId = existsSync(prodConfigPath)
    ? (JSON.parse(readFileSync(prodConfigPath, "utf8")) as { productionReqcBatchId?: string }).productionReqcBatchId
    : null;
  const productionLiveByAsset = prodBatchId
    ? loadLiveByAsset(join(projectDir, "claude-opus-reqc", prodBatchId, "live"))
    : new Map();
  const adjudications = existsSync(join(projectDir, "production-executions", "tll_production_2026-12-18", "adjudications.json"))
    ? (JSON.parse(readFileSync(join(projectDir, "production-executions", "tll_production_2026-12-18", "adjudications.json"), "utf8")) as {
        items: Array<{ assetId: string; adjudicatedVerdict: string }>;
      }).items
    : [];
  const adjudicationById = new Map(adjudications.map((a) => [a.assetId, a.adjudicatedVerdict]));
  const effectiveCorrectionById = effectiveCorrectionByAsset(projectDir);
  const uncertain = new Set(["ast_251a555c-db75-4bf3-92ce-c37c45712663", "ast_c56c142d-0b6a-44b0-aac9-8a49b9995439"]);
  const profileRepairPath = join(projectDir, "production-executions", "tll_production_2026-12-18", "repairs", "kavya-profile-repair-result.json");
  const profileRepair = existsSync(profileRepairPath)
    ? JSON.parse(readFileSync(profileRepairPath, "utf8")) as {
        parentAssetId: string;
        childAssetId?: string;
        repairStatus?: string;
        generationCostUsd?: number;
        postRepairQc?: { cost?: { totalActualUsd?: number }; verdict?: string };
        totalLifecycleCostUsd?: number;
      }
    : null;
  const summaryPath = join(projectDir, "claude-opus-reqc", input.liveBatchId, "live-execution-summary.json");
  const costPath = join(projectDir, "claude-opus-reqc", input.liveBatchId, "cost-accounting.json");
  const batchCost = existsSync(costPath)
    ? (JSON.parse(readFileSync(costPath, "utf8")) as {
        completedAt?: string;
        totalInputTokens?: number;
        totalOutputTokens?: number;
        totalCacheReadTokens?: number;
        totalCacheCreationTokens?: number;
        totalActualCostUsd?: number;
      })
    : null;
  const executedAt = batchCost?.completedAt
    ?? (existsSync(summaryPath)
      ? (JSON.parse(readFileSync(summaryPath, "utf8")) as { executedAt?: string }).executedAt ?? null
      : null);

  const submissionDir = join(projectDir, "qc-verdict-submissions");
  const submissions = existsSync(submissionDir)
    ? readdirSync(submissionDir)
      .filter((f) => f.endsWith(".json"))
      .map((f) => JSON.parse(readFileSync(join(submissionDir, f), "utf8")) as Record<string, unknown>)
    : [];

  function buildRow(evalRow: (typeof manifest.evaluations)[0], eligibility: "eligible" | "excluded"): TllV2ReqcRow {
    const asset = input.store.getAsset(projectId, evalRow.assetId);
    const referenceImageUrls: TllV2ReqcRow["referenceImageUrls"] = [];
    for (const refId of asset.referenceAssetIds) {
      const ref = input.store.getAsset(projectId, refId);
      referenceImageUrls.push({
        assetId: refId,
        label: ref.view ?? ref.deliverableType,
        url: `/image/${projectId}/${refId}`,
      });
    }
    const faceCropUrls: TllV2ReqcRow["faceCropUrls"] = [];
    try {
      for (const crop of labelledFaceCropsFromTarget(input.store.readBytes(asset))) {
        faceCropUrls.push({
          label: crop.label,
          url: `/crop/${projectId}/${evalRow.assetId}/${crop.label === "SCREEN-LEFT" ? "screen-left" : "screen-right"}.png`,
        });
      }
    } catch {
      // optional
    }

    const live = liveByAsset.get(evalRow.assetId);
    const claudeSubs = submissions
      .filter((s) => {
        const snap = s.packetSnapshot as { targetId?: string; asset?: { sha256?: string } } | undefined;
        return snap?.targetId === evalRow.assetId
          && snap?.asset?.sha256 === asset.sha256
          && s.reviewerMode === "claude_code_opus"
          && s.batchId === input.liveBatchId;
      })
      .sort((a, b) => String(b.recordedAt).localeCompare(String(a.recordedAt)));
    const latest = claudeSubs.find((s) => s.batchId === input.liveBatchId) ?? claudeSubs[0];

    const excluded = eligibility === "excluded";
    let reviewStatus: TllV2ReqcRow["reviewStatus"] = excluded ? "excluded" : "pending";
    if (!excluded && (live?.submissionId || latest)) reviewStatus = "reviewed";

    const verdict = excluded
      ? null
      : (live?.verdict ?? (latest?.verdict as string) ?? (live?.ok === false ? "blocked" : null));
    const workflowState = (live?.workflowState ?? latest?.workflowState) as string | null ?? null;

    const auditRow = auditByAsset.get(evalRow.assetId);
    const costWithRecon = live?.costBreakdown
      ? {
          ...live.costBreakdown,
          reconciliationDeltaUsd:
            (live.costBreakdown as { reconciliationDeltaUsd?: number }).reconciliationDeltaUsd
            ?? (live.costBreakdown.tokenDerivedTotalUsd != null && live.costBreakdown.providerReportedTotalUsd != null
              ? live.costBreakdown.providerReportedTotalUsd - live.costBreakdown.tokenDerivedTotalUsd
              : null),
        }
      : live?.costBreakdown ?? null;

    return {
      assetId: evalRow.assetId,
      characterName: evalRow.characterName || characterName(input.project, evalRow.characterCode),
      entityCode: evalRow.characterCode,
      stage: evalRow.stage,
      deliverableType: evalRow.deliverableType,
      checklistVersion: evalRow.checklistVersion,
      targetSha256: asset.sha256,
      referenceHashes: evalRow.referenceSha256,
      eligibility,
      exclusionReason: excluded ? evalRow.statusReason : null,
      reviewStatus,
      verdict,
      workflowState,
      submissionId: (live?.submissionId ?? latest?.submissionId) as string | null ?? null,
      recordedAt: (latest?.recordedAt as string) ?? null,
      answers: live?.answers ?? (latest?.answers as TllV2ReqcRow["answers"]) ?? [],
      technicalResults: live?.technical ?? [],
      failureNotes: live?.error ?? null,
      validatedClassification: auditRow?.validatedClassification ?? null,
      independentVerdict: auditRow?.independentVerdict ?? null,
      auditExplanation: auditRow?.auditExplanation ?? null,
      repairFeedback: auditRow?.repairFeedback ?? null,
      opusFailureJustified: auditRow?.opusFailureJustified ?? null,
      checklistVersionLabelMismatch: labelMismatchByAsset.get(evalRow.assetId) ?? false,
      opusBatchVerdict: auditRow?.originalOpusVerdict ?? live?.verdict ?? null,
      liveCostUsd: live?.costUsd ?? null,
      tokenUsage: live?.tokens ?? null,
      costBreakdown: costWithRecon,
      targetImageUrl: `/image/${projectId}/${evalRow.assetId}`,
      referenceImageUrls,
      faceCropUrls,
      repairSmoke:
        scarRepair && scarRepair.parentAssetId === evalRow.assetId
          ? {
              childAssetId: scarRepair.childAssetId ?? null,
              childImageUrl: scarRepair.childAssetId ? `/image/${projectId}/${scarRepair.childAssetId}` : null,
              repairStatus: scarRepair.repairStatus ?? null,
              generationCostUsd: scarRepair.generationCostUsd ?? null,
              postRepairQcCostUsd: scarRepair.postRepairQc?.cost?.totalActualUsd ?? null,
              totalLifecycleCostUsd: scarRepair.totalLifecycleCostUsd ?? null,
              postRepairVerdict: scarRepair.postRepairQc?.verdict ?? null,
            }
          : profileRepair && profileRepair.parentAssetId === evalRow.assetId
            ? {
                childAssetId: profileRepair.childAssetId ?? null,
                childImageUrl: profileRepair.childAssetId ? `/image/${projectId}/${profileRepair.childAssetId}` : null,
                repairStatus: profileRepair.repairStatus ?? null,
                generationCostUsd: profileRepair.generationCostUsd ?? null,
                postRepairQcCostUsd: profileRepair.postRepairQc?.cost?.totalActualUsd ?? null,
                totalLifecycleCostUsd: profileRepair.totalLifecycleCostUsd ?? null,
                postRepairVerdict: profileRepair.postRepairQc?.verdict ?? null,
              }
            : null,
      productionReqcVerdict: productionLiveByAsset.get(evalRow.assetId)?.verdict ?? null,
      productionReqcAnswers: productionLiveByAsset.get(evalRow.assetId)?.answers ?? [],
      adjudicatedVerdict: adjudicationById.get(evalRow.assetId) ?? null,
      humanReviewRequired: uncertain.has(evalRow.assetId),
      currentAcceptedAssetId:
        evalRow.assetId === "ast_0c19519e-2b15-4ce3-856c-702e3e5f3847" && scarRepair?.childAssetId
          ? scarRepair.childAssetId
          : evalRow.assetId === "ast_a1a06b05-368c-438f-908b-bff47b473f31" && profileRepair?.childAssetId
            ? profileRepair.childAssetId
            : evalRow.assetId,
      effectiveVerdict:
        adjudicationById.get(evalRow.assetId)
        ?? effectiveCorrectionById.get(evalRow.assetId)?.correctedEffectiveVerdict
        ?? productionLiveByAsset.get(evalRow.assetId)?.verdict
        ?? live?.verdict
        ?? null,
    };
  }

  const sortEval = (a: (typeof manifest.evaluations)[0], b: (typeof manifest.evaluations)[0]) =>
    a.characterName.localeCompare(b.characterName)
    || a.deliverableType.localeCompare(b.deliverableType)
    || a.stage.localeCompare(b.stage);

  const eligibleEvals = manifest.evaluations.filter((e) => e.dryRunReady).sort(sortEval);
  const excludedEvals = manifest.evaluations.filter((e) => !e.dryRunReady).sort(sortEval);
  const allEvals = [...manifest.evaluations].sort((a, b) => {
    const rank = (d: string) => (d === "character_design" ? 0 : d === "character_reference_sheet" ? 1 : 2);
    return rank(a.deliverableType) - rank(b.deliverableType) || sortEval(a, b);
  });
  const eligible = eligibleEvals.map((e) => buildRow(e, "eligible"));
  const excluded = excludedEvals.map((e) => buildRow(e, "excluded"));
  const byType = (type: string) =>
    allEvals.filter((e) => e.deliverableType === type).map((e) => buildRow(e, e.dryRunReady ? "eligible" : "excluded"));

  const pass = eligible.filter((r) => r.verdict === "pass").length;
  const fail = eligible.filter((r) => r.verdict === "fail" || r.verdict === "fix").length;
  const needsPerson = eligible.filter((r) => r.workflowState === "needs_person" || r.verdict === "needs_person").length;
  const reviewed = eligible.filter((r) => r.reviewStatus === "reviewed").length;
  const pending = eligible.length - reviewed;
  const totalCostUsd = batchCost?.totalActualCostUsd ?? eligible.reduce((s, r) => s + (r.liveCostUsd ?? 0), 0);
  const agg = eligible.reduce(
    (a, r) => {
      const c = r.costBreakdown;
      if (!c) return a;
      return {
        input: a.input + c.inputCostUsd,
        output: a.output + c.outputCostUsd,
        cacheRead: a.cacheRead + c.cacheReadCostUsd,
        cacheCreation: a.cacheCreation + c.cacheCreationCostUsd,
      };
    },
    { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 },
  );

  return {
    build: TLL_V2_REQC_DASHBOARD_BUILD,
    projectId,
    dryManifestBatchId: manifest.batchId,
    liveBatchId: input.liveBatchId,
    historicalLiveBatchId: input.liveBatchId.startsWith("tll_full_25")
      ? "tll_v2_simple_reqc_live_2026-12-18_prep"
      : null,
    canonicalApprovedDesign: manifest.canonicalApprovedDesign ?? null,
    model: "claude-opus-5-5",
    executedAt,
    sections: {
      character_design: byType("character_design"),
      reference_views: byType("character_reference_sheet"),
      expression_sets: byType("expression_set"),
    },
    summary: {
      totalAssets: manifest.evaluations.length,
      eligibleTotal: eligible.length,
      excludedTotal: excluded.length,
      reviewed,
      pass,
      fail,
      needsPerson,
      pending,
      totalCostUsd,
      totalInputTokens: batchCost?.totalInputTokens ?? eligible.reduce((s, r) => s + (r.tokenUsage?.input ?? 0), 0),
      totalOutputTokens: batchCost?.totalOutputTokens ?? eligible.reduce((s, r) => s + (r.tokenUsage?.output ?? 0), 0),
      totalCacheReadTokens: batchCost?.totalCacheReadTokens ?? eligible.reduce((s, r) => s + (r.tokenUsage?.cacheRead ?? 0), 0),
      totalCacheCreationTokens: batchCost?.totalCacheCreationTokens ?? eligible.reduce((s, r) => s + (r.tokenUsage?.cacheCreation ?? 0), 0),
      aggregateInputCostUsd: agg.input,
      aggregateOutputCostUsd: agg.output,
      aggregateCacheReadCostUsd: agg.cacheRead,
      aggregateCacheCreationCostUsd: agg.cacheCreation,
      auditPass: auditSummary?.independent?.pass ?? eligible.filter((r) => r.independentVerdict === "pass").length,
      auditFail: auditSummary?.independent?.fail ?? eligible.filter((r) => r.independentVerdict === "fail").length,
      auditUncertain: auditSummary?.independent?.uncertain ?? eligible.filter((r) => r.independentVerdict === "uncertain").length,
      groupA: auditSummary?.repairEligibilityGroups?.A_valid_pass ?? 0,
      groupB: auditSummary?.repairEligibilityGroups?.B_confirmed_repairable ?? 0,
      groupC: auditSummary?.repairEligibilityGroups?.C_uncertain ?? 0,
      groupD: auditSummary?.repairEligibilityGroups?.D_technical_block ?? 0,
    },
    eligible,
    excluded,
    blueHour: loadOptionalProjectDashboard(input.store, "fixtures/THE_BLUE_HOUR/project.json"),
    prj1147: loadOptionalProjectDashboard(input.store, "fixtures/PRJ_1147_CALL/project.json"),
  };
}