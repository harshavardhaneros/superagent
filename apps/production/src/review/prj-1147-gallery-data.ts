import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { AssetRecord, ProjectFixture } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { loadLadderForAsset } from "../qc/repair-ladder.ts";

export type GalleryStageId =
  | "character_design"
  | "reference_views"
  | "expressions"
  | "costumes"
  | "props"
  | "locations"
  | "scene_keys"
  | "storyboards"
  | "keyframes";

export type SlotOutcomeBucket =
  | "pass_first"
  | "pass_after_repair"
  | "fail_first"
  | "fail_after_repair"
  | "pending_review"
  | "missing";

export interface GalleryImageRow {
  assetId: string;
  deliverableId: string | null;
  stage: string;
  entityCode: string;
  viewOrLook: string | null;
  label: string;
  imageUrl: string;
  parentAssetId: string | null;
  revision: number;
  qcStatus: string;
  workflowState: string | null;
  expectedIdentity: string | null;
  geminiVerdict: string | null;
  claudeHistoricalVerdict: string | null;
  claudeCorrectedVerdict: string | null;
  claudeVerdict: string | null;
  claudeSubmissionId: string | null;
  effectiveVerdict: string | null;
  qcVerdictSource: "corrected_claude" | "historical_claude" | "gemini_historical" | "asset_status" | null;
  verdict: string | null;
  geminiFailureSummary: string | null;
  claudeFailureSummary: string | null;
  failureSummary: string | null;
  repaired: boolean;
  repairAction: string | null;
  repairAttempt: number | null;
  criterionAnswers: Array<{ item: string; answer: string; evidence: string }>;
}

export interface ManifestRow {
  deliverableId: string;
  entityCode: string;
  lookOrViewOrScene: string;
  stage: string;
  qcCategory: string;
  requiredVisual?: string;
}

export interface GalleryDeliverableSlot {
  deliverableId: string;
  stageId: GalleryStageId;
  manifestStage: string;
  title: string;
  subtitle: string;
  requiredVisual: string | null;
  outcome: SlotOutcomeBucket;
  canonical: GalleryImageRow | null;
  /** Prior attempts (older revisions), oldest first. */
  history: GalleryImageRow[];
  repairAttemptCount: number;
}

export interface GalleryStageBlock {
  stageId: GalleryStageId;
  title: string;
  pipelineOrder: number;
  manifestTotal: number;
  passFirst: number;
  passAfterRepair: number;
  failFirst: number;
  failAfterRepair: number;
  pendingReview: number;
  missing: number;
  finalPass: number;
  finalFail: number;
  slots: GalleryDeliverableSlot[];
}

export interface GalleryRunTotals {
  manifestSlots: number;
  passFirst: number;
  passAfterRepair: number;
  failFirst: number;
  failAfterRepair: number;
  pendingReview: number;
  missing: number;
  finalPass: number;
  finalFail: number;
  repairSlotsTouched: number;
}

const STAGE_META: Array<{ id: GalleryStageId; title: string; order: number }> = [
  { id: "character_design", title: "1 · Character designs", order: 1 },
  { id: "reference_views", title: "2 · Reference views", order: 2 },
  { id: "expressions", title: "3 · Expression sets", order: 3 },
  { id: "costumes", title: "4 · Costumes", order: 4 },
  { id: "props", title: "5 · Props", order: 5 },
  { id: "locations", title: "6 · Locations", order: 6 },
  { id: "scene_keys", title: "7 · Scene keys", order: 7 },
  { id: "storyboards", title: "8 · Storyboards", order: 8 },
  { id: "keyframes", title: "9 · Keyframes", order: 9 },
];

export function qcCategoryToStageId(qcCategory: string): GalleryStageId {
  if (qcCategory === "character_design") return "character_design";
  if (qcCategory === "character_reference_sheet") return "reference_views";
  if (qcCategory === "expression_set") return "expressions";
  if (qcCategory === "costume_reference") return "costumes";
  if (qcCategory === "prop_reference") return "props";
  if (qcCategory === "location_design") return "locations";
  if (qcCategory === "scene_key") return "scene_keys";
  if (qcCategory === "storyboard") return "storyboards";
  if (qcCategory === "keyframe") return "keyframes";
  return "scene_keys";
}

function stageForAsset(asset: AssetRecord): GalleryStageId {
  return qcCategoryToStageId(asset.deliverableType);
}

function failureSummaryFromReport(
  report:
    | { verdict: string; repairHint?: string; answers: Array<{ item: string; answer: string; evidence: string; mustPass?: boolean }> }
    | undefined,
): string | null {
  if (!report || report.verdict === "pass") return null;
  const failed = report.answers.filter((a) => a.answer === "fail" || (a.mustPass && a.answer === "not_visible"));
  if (!failed.length) return report.repairHint ?? null;
  return failed.map((f) => `${f.item}: ${f.evidence.slice(0, 120)}`).join(" | ");
}

const PRJ1147_HISTORICAL_OPUS_BATCH = "prj_1147_opus_reqc_2026-12-21_345021c2";

type ClaudeSubmissionRow = {
  submissionId: string;
  batchId: string | null;
  verdict: string | null;
  workflowState: string | null;
  recordedAt: string;
  answers: Array<{ item: string; answer: string; evidence: string }>;
};

function listClaudeSubmissions(projectDir: string, assetId: string, sha256: string): ClaudeSubmissionRow[] {
  const submissionDir = join(projectDir, "qc-verdict-submissions");
  if (!existsSync(submissionDir)) return [];
  return readdirSync(submissionDir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(join(submissionDir, f), "utf8")) as Record<string, unknown>)
    .filter((s) => {
      const snap = s.packetSnapshot as { targetId?: string; asset?: { sha256?: string } } | undefined;
      return snap?.targetId === assetId && snap?.asset?.sha256 === sha256 && s.reviewerMode === "claude_code_opus";
    })
    .map((s) => ({
      submissionId: String(s.submissionId ?? ""),
      batchId: (s.batchId as string | null) ?? null,
      verdict: (s.verdict as string | null) ?? null,
      workflowState: (s.workflowState as string | null) ?? null,
      recordedAt: String(s.recordedAt ?? ""),
      answers: (s.answers as Array<{ item: string; answer: string; evidence: string }>) ?? [],
    }))
    .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
}

function pickClaudeSubmission(subs: ClaudeSubmissionRow[], match: (batchId: string | null) => boolean): ClaudeSubmissionRow | null {
  return subs.find((s) => match(s.batchId)) ?? null;
}

function geminiPlaceholderVerdict(projectDir: string, assetId: string): string | null {
  const path = join(projectDir, "assets", assetId, "qc.json");
  if (!existsSync(path)) return null;
  return (JSON.parse(readFileSync(path, "utf8")) as { verdict?: string }).verdict ?? null;
}

function manifestMatchesAsset(m: ManifestRow, asset: AssetRecord): boolean {
  if (m.qcCategory !== asset.deliverableType) return false;
  switch (m.qcCategory) {
    case "character_design":
      return asset.entityCode === m.entityCode;
    case "character_reference_sheet":
      return asset.entityCode === m.entityCode && asset.view === m.lookOrViewOrScene;
    case "costume_reference":
      return asset.entityCode === m.lookOrViewOrScene;
    case "prop_reference":
      return asset.entityCode === m.entityCode;
    case "location_design":
      return asset.entityCode === m.entityCode;
    case "scene_key":
      return asset.entityCode === m.entityCode || asset.view === m.entityCode;
    default:
      return false;
  }
}

function slotTitle(m: ManifestRow): string {
  if (m.qcCategory === "character_design") return m.entityCode;
  if (m.qcCategory === "character_reference_sheet") return `${m.entityCode} · ${m.lookOrViewOrScene}`;
  return m.lookOrViewOrScene;
}

function buildGalleryRow(
  projectDir: string,
  projectId: string,
  asset: AssetRecord,
  deliverableId: string | null,
  requiredVisual: string | null = null,
): GalleryImageRow {
  const ladder = loadLadderForAsset(projectDir, asset);
  const lastEntry = ladder?.entries.at(-1);
  const geminiVerdict = geminiPlaceholderVerdict(projectDir, asset.assetId);
  const claudeSubs = listClaudeSubmissions(projectDir, asset.assetId, asset.sha256);
  const claudeHistorical = pickClaudeSubmission(
    claudeSubs,
    (id) => id === PRJ1147_HISTORICAL_OPUS_BATCH || (Boolean(id) && !id!.includes("corrected")),
  );
  const claudeCorrected = pickClaudeSubmission(
    claudeSubs,
    (id) => Boolean(id?.includes("corrected") || id?.includes("_stage_") || id?.includes("prop_smoke")),
  );
  const claudePrimary = claudeCorrected ?? claudeHistorical;
  const claudeFailure = claudePrimary
    ? failureSummaryFromReport({
      verdict: claudePrimary.verdict ?? "fail",
      answers: claudePrimary.answers.map((a) => ({ ...a, mustPass: true })),
    })
    : null;
  const geminiFailure = failureSummaryFromReport(
    existsSync(join(projectDir, "assets", asset.assetId, "qc.json"))
      ? (JSON.parse(readFileSync(join(projectDir, "assets", asset.assetId, "qc.json"), "utf8")) as {
        verdict: string;
        repairHint?: string;
        answers: Array<{ item: string; answer: string; evidence: string; mustPass?: boolean }>;
      })
      : undefined,
  );
  const effectiveVerdict = claudeCorrected?.verdict ?? claudeHistorical?.verdict ?? geminiVerdict ?? asset.qcStatus;
  const qcVerdictSource = claudeCorrected?.verdict
    ? "corrected_claude"
    : claudeHistorical?.verdict
      ? "historical_claude"
      : geminiVerdict
        ? "gemini_historical"
        : asset.qcStatus
          ? "asset_status"
          : null;
  return {
    assetId: asset.assetId,
    deliverableId,
    expectedIdentity: requiredVisual,
    stage: stageForAsset(asset),
    entityCode: asset.entityCode,
    viewOrLook: asset.view ?? null,
    label: `${asset.entityCode}${asset.view ? ` · ${asset.view}` : ""}`,
    imageUrl: `/image/${projectId}/${asset.assetId}`,
    parentAssetId: asset.parentAssetId ?? null,
    revision: asset.revision,
    qcStatus: asset.qcStatus,
    workflowState: claudePrimary?.workflowState ?? asset.workflowState ?? null,
    geminiVerdict,
    claudeHistoricalVerdict: claudeHistorical?.verdict ?? null,
    claudeCorrectedVerdict: claudeCorrected?.verdict ?? null,
    claudeVerdict: claudePrimary?.verdict ?? null,
    claudeSubmissionId: claudePrimary?.submissionId ?? null,
    effectiveVerdict,
    verdict: effectiveVerdict,
    qcVerdictSource,
    geminiFailureSummary: geminiFailure,
    claudeFailureSummary: claudeFailure,
    failureSummary: claudeFailure ?? geminiFailure,
    repaired: Boolean(asset.parentAssetId && asset.revision > 1),
    repairAction: lastEntry?.repairAction ?? null,
    repairAttempt: lastEntry?.attemptNo ?? null,
    criterionAnswers: claudePrimary?.answers ?? [],
  };
}

function pickCanonicalAsset(candidates: AssetRecord[], projectDir?: string): AssetRecord | null {
  if (!candidates.length) return null;
  const current = candidates.filter((a) => a.lineage === "current");
  const pool = current.length ? current : candidates;
  const sorted = [...pool].sort((a, b) => b.revision - a.revision || String(b.createdAt).localeCompare(String(a.createdAt)));
  if (projectDir) {
    const passing = sorted.filter((asset) => {
      const subs = listClaudeSubmissions(projectDir, asset.assetId, asset.sha256);
      return subs.some((s) => s.verdict === "pass");
    });
    if (passing.length) return passing[0]!;
  }
  return sorted[0] ?? null;
}

function classifyOutcome(canonical: GalleryImageRow | null, history: GalleryImageRow[]): SlotOutcomeBucket {
  if (!canonical) return "missing";
  const hadRepair = history.length > 0 || canonical.revision > 1 || Boolean(canonical.parentAssetId);
  const effective = canonical.effectiveVerdict;
  if (effective === "pass") return hadRepair ? "pass_after_repair" : "pass_first";
  if (canonical.claudeVerdict === "fail") return hadRepair ? "fail_after_repair" : "fail_first";
  if (canonical.geminiVerdict === "fail" || canonical.qcStatus === "fail") {
    return hadRepair ? "fail_after_repair" : "fail_first";
  }
  if (effective !== "pass" && effective !== "fail" && canonical.claudeVerdict === null) {
    return "pending_review";
  }
  if (effective === "fail") return hadRepair ? "fail_after_repair" : "fail_first";
  return "pending_review";
}

function sumStageCounts(slots: GalleryDeliverableSlot[]): Omit<GalleryStageBlock, "stageId" | "title" | "pipelineOrder" | "slots"> {
  const counts = {
    manifestTotal: slots.length,
    passFirst: 0,
    passAfterRepair: 0,
    failFirst: 0,
    failAfterRepair: 0,
    pendingReview: 0,
    missing: 0,
    finalPass: 0,
    finalFail: 0,
  };
  for (const slot of slots) {
    if (slot.outcome === "pass_first") counts.passFirst++;
    if (slot.outcome === "pass_after_repair") counts.passAfterRepair++;
    if (slot.outcome === "fail_first") counts.failFirst++;
    if (slot.outcome === "fail_after_repair") counts.failAfterRepair++;
    if (slot.outcome === "pending_review") counts.pendingReview++;
    if (slot.outcome === "missing") counts.missing++;
    if (slot.outcome === "pass_first" || slot.outcome === "pass_after_repair") counts.finalPass++;
    else if (slot.outcome !== "pending_review" && slot.outcome !== "missing") counts.finalFail++;
  }
  return counts;
}

export function loadPrj1147Gallery(store: FileAssetStore, project: ProjectFixture): {
  projectId: string;
  handoffBinding: ProjectFixture["worldHandoffBinding"];
  opusBatchId: string | null;
  publicGalleryNote: string | null;
  stagePipeline: GalleryStageBlock[];
  totals: GalleryRunTotals;
  sections: Record<string, GalleryImageRow[]>;
  failed: GalleryImageRow[];
  repaired: GalleryImageRow[];
} {
  const projectDir = store.projectDir(project.projectId);
  const manifest: ManifestRow[] = existsSync(join(projectDir, "deliverable-manifest.json"))
    ? (JSON.parse(readFileSync(join(projectDir, "deliverable-manifest.json"), "utf8")) as { manifest?: ManifestRow[] }).manifest ?? []
    : [];
  const bindingPath = join(projectDir, "claude-opus-reqc");
  let opusBatchId: string | null = null;
  if (existsSync(bindingPath)) {
    for (const batch of readdirSync(bindingPath).sort().reverse()) {
      const bind = join(bindingPath, batch, "dashboard-binding.json");
      if (existsSync(bind)) {
        opusBatchId = (JSON.parse(readFileSync(bind, "utf8")) as { liveBatchId?: string }).liveBatchId ?? batch;
        break;
      }
    }
  }
  const metaPath = join(store.projectDir(project.projectId), "prj-1147-public-gallery.json");
  const publicGalleryNote = existsSync(metaPath)
    ? (JSON.parse(readFileSync(metaPath, "utf8")) as { publicUrl?: string }).publicUrl ?? null
    : null;

  const allAssets = store.listAssets(project.projectId);
  const slotsByStage = new Map<GalleryStageId, GalleryDeliverableSlot[]>();
  for (const meta of STAGE_META) slotsByStage.set(meta.id, []);

  for (const m of manifest) {
    const stageId = qcCategoryToStageId(m.qcCategory);
    const matched = allAssets.filter((a) => manifestMatchesAsset(m, a));
    const canonicalAsset = pickCanonicalAsset(matched, projectDir);
    const historyAssets = matched
      .filter((a) => canonicalAsset && a.assetId !== canonicalAsset.assetId)
      .sort((a, b) => a.revision - b.revision || String(a.createdAt).localeCompare(String(b.createdAt)));
    const canonical = canonicalAsset
      ? buildGalleryRow(projectDir, project.projectId, canonicalAsset, m.deliverableId, m.requiredVisual ?? null)
      : null;
    const history = historyAssets.map((a) =>
      buildGalleryRow(projectDir, project.projectId, a, m.deliverableId, m.requiredVisual ?? null),
    );
    const ladder = canonicalAsset ? loadLadderForAsset(projectDir, canonicalAsset) : null;
    const repairAttemptCount = ladder?.completedAttempts ?? Math.max(0, matched.length - 1);
    const slot: GalleryDeliverableSlot = {
      deliverableId: m.deliverableId,
      stageId,
      manifestStage: m.stage,
      title: slotTitle(m),
      subtitle: m.entityCode,
      requiredVisual: m.requiredVisual ?? null,
      outcome: classifyOutcome(canonical, history),
      canonical,
      history,
      repairAttemptCount,
    };
    slotsByStage.get(stageId)!.push(slot);
  }

  const stagePipeline: GalleryStageBlock[] = STAGE_META.map((meta) => {
    const slots = slotsByStage.get(meta.id) ?? [];
    return {
      stageId: meta.id,
      title: meta.title,
      pipelineOrder: meta.order,
      slots,
      ...sumStageCounts(slots),
    };
  });

  const allSlots = stagePipeline.flatMap((s) => s.slots);
  const totals: GalleryRunTotals = {
    ...sumStageCounts(allSlots),
    manifestSlots: manifest.length,
    repairSlotsTouched: allSlots.filter((s) => s.history.length > 0 || (s.canonical?.revision ?? 0) > 1).length,
  };

  const currentRows = allAssets
    .filter((a) => a.lineage === "current")
    .map((asset) => {
      const match = manifest.find((m) => manifestMatchesAsset(m, asset));
      return buildGalleryRow(projectDir, project.projectId, asset, match?.deliverableId ?? null);
    });

  const sections: Record<string, GalleryImageRow[]> = {
    character_design: [],
    reference_views: [],
    expressions: [],
    costumes: [],
    props: [],
    locations: [],
    scene_keys: [],
    storyboards: [],
    keyframes: [],
  };
  for (const row of currentRows) {
    if (sections[row.stage]) sections[row.stage]!.push(row);
    else sections[row.stage] = [row];
  }

  return {
    projectId: project.projectId,
    handoffBinding: project.worldHandoffBinding,
    opusBatchId,
    publicGalleryNote,
    stagePipeline,
    totals,
    sections,
    failed: currentRows.filter((r) => r.effectiveVerdict !== "pass"),
    repaired: currentRows.filter((r) => r.repaired),
  };
}