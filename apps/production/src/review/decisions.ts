import { randomUUID } from "node:crypto";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { readEffectiveQcReport } from "../qc/authoritative-qc.ts";
import { buildImageChecklist } from "../qc/checklist-v2.ts";
import { productionEligibility, readQcEvaluation } from "../qc/enforce.ts";
import { identityObservationSummary } from "../qc/observation-state.ts";
import { qcQualifies, referenceLibraryReady, referenceViewForSlot, referenceViewGateQualifies, selectedDesign, technicalQualifies } from "../workflows/gates.ts";
import { aaravReferencePresentation, isAaravReferenceSheet } from "./aarav-reference-display.ts";
import { deriveStudioAssetDisplay } from "./studio-display.ts";
import { readLatestIdentityMarkVerification } from "./identity-mark-verification.ts";
import { summarizeG1Eligibility } from "./g1-eligibility.ts";
import { isLastLetterProject } from "../workflows/gates.ts";
import { referenceViewStudioQualification } from "../qc/view-qualification.ts";
import { loadLadderForAsset, repairStatusLine } from "../qc/repair-ladder.ts";
import { ensureRepairLadderForSlot } from "../qc/seed-repair-ladder.ts";
import { summarizeProjectStages, type ProjectStageSnapshot } from "../workflows/stage-progress.ts";
import { g1LocksDownstreamProduction } from "../workflows/lookdev-package.ts";
import { readSupplementalVisionHint } from "../qc/promote-supplemental.ts";
import { buildIndependentPacket } from "../qc/independent.ts";
import { buildReviewerPayload, reviewerHostStatus } from "../qc/reviewer-host.ts";
import { measureImage } from "../qc/review.ts";
import { technicalChecks } from "../qc/technical-v2.ts";
import { refreshCandidateComparison } from "../look/candidate-comparison.ts";
import { requiredExpressions } from "../look/brief.ts";
import { DESIGN_OPTIONS, designOptionsFor } from "../prompts/recipes.ts";
import type { AssetRecord, ProjectFixture, QcReport } from "../schemas.ts";
import { FileAssetStore } from "../storage/fs-store.ts";
import {
  buildExpressionChecklistRows,
  buildExpressionVisionReevalDisplay,
  expressionVisionBatchBanner,
  expressionV2SimpleBatchBanner,
  loadExpressionVisionBatchMeta,
  loadExpressionV2SimpleBatchMeta,
  loadExpressionV2SimpleReevalByAsset,
  loadExpressionVisionReevalByAsset,
  resolveExpressionVisionReevalProjectDir,
  summarizeExpressionChecklistFailure,
  type ExpressionVisionReevalDisplay,
  type ExpressionVisionReevalRow,
  type StoredExpressionVisionReeval,
} from "./expression-vision-reeval-display.ts";

export type ReviewDecisionName = "approve" | "reject" | "revision_requested" | "accept_with_deviation";

export interface ReviewDecisionInput {
  projectId: string;
  assetId: string;
  decision: ReviewDecisionName;
  reviewer: string;
  note?: string;
}

export interface ReviewAuditEvent {
  id: string;
  at: string;
  projectId: string;
  assetId: string;
  decision: ReviewDecisionName;
  reviewer: string;
  note: string;
  previousState: string;
  result: "applied" | "refused";
  reason?: string;
  /** Studio approval only: sha256 of the asset bytes when the decision was applied. */
  approvedSha256?: string;
  acceptedItemIds?: string[];
  qcEvaluationId?: string;
}

export class ReviewRefusal extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReviewRefusal";
  }
}

const REVIEWABLE = new Set([
  "character_design",
  "character_reference_sheet",
  "expression_set",
  "costume_reference",
  "prop_reference",
  "prop_reference_sheet",
  "location_design",
  "location_reference_sheet",
  "scene_key",
  "storyboard_frame",
  "keyframe_first",
  "keyframe_middle",
  "keyframe_last",
  "frame_patch",
]);

export function recordReviewDecision(store: FileAssetStore, input: ReviewDecisionInput): { asset: AssetRecord; audit: ReviewAuditEvent } {
  if (!["approve", "reject", "revision_requested"].includes(input.decision)) throw new ReviewRefusal("Unknown decision.");
  const reviewer = input.reviewer.trim();
  if (reviewer.length < 2) throw new ReviewRefusal("A reviewer name is required.");
  const note = input.note?.trim() ?? "";
  if (input.decision !== "approve" && note.length < 8) throw new ReviewRefusal("Rejection and revision notes must be at least 8 characters.");
  let asset: AssetRecord;
  try {
    asset = store.getAsset(input.projectId, input.assetId);
  } catch {
    throw new ReviewRefusal(`Asset ${input.assetId} was not found.`);
  }
  const previousState = asset.approval.state;
  const refuse = (reason: string): never => {
    const audit = writeAudit(store, input.projectId, { asset, decision: input.decision, reviewer, note, previousState, result: "refused", reason });
    throw new ReviewRefusal(reason + ` Audit ${audit.id}.`);
  };
  if (!REVIEWABLE.has(asset.deliverableType)) refuse(`${asset.deliverableType} is not reviewed on this page.`);
  if (asset.lineage === "stale") refuse(`${asset.assetId} is stale and cannot be approved.`);
  if (input.decision === "approve" && asset.approval.state === "approved") refuse(`${asset.assetId} is already approved.`);
  if (input.decision === "approve") {
    const conflict = canonicalConflict(store, input.projectId, asset);
    if (conflict) refuse(conflict);
    if (asset.deliverableType === "character_reference_sheet") {
      if (isAaravReferenceSheet(input.projectId, asset)) {
        if (!technicalQualifies(store, asset)) {
          refuse(`${asset.assetId} failed hard technical validation. Repair the image before Studio approval.`);
        }
      } else if (!qcQualifies(store, asset)) {
        refuse(`${asset.assetId} is not authoritative QC pass. Approve only after QC pass and any required human identity verification.`);
      }
    }
  }
  const state = input.decision === "approve" ? "approved" : input.decision === "reject" ? "rejected" : "pending";
  const updated = store.setApproval(input.projectId, asset.assetId, {
    state,
    by: reviewer,
    at: new Date().toISOString(),
    note: note || undefined,
    channel: "script",
    approvedSha256: input.decision === "approve" ? asset.sha256 : undefined,
    decisionKind: input.decision === "approve" ? "qc_pass" : undefined,
  });
  const audit = writeAudit(store, input.projectId, { asset: updated, decision: input.decision, reviewer, note, previousState, result: "applied" });
  return { asset: updated, audit };
}

function canonicalConflict(store: FileAssetStore, projectId: string, asset: AssetRecord): string | undefined {
  const approved = store.listAssets(projectId).filter((item) => item.assetId !== asset.assetId && item.entityCode === asset.entityCode && item.deliverableType === asset.deliverableType && item.approval.state === "approved" && item.lineage !== "stale");
  if (asset.deliverableType === "character_design" && approved.length > 0) {
    return `${approved[0]!.assetId} is already the approved concept. Reject it before approving another.`;
  }
  if (approved.some((item) => (item.view ?? "") === (asset.view ?? ""))) {
    return `An approved ${asset.deliverableType} already covers this subject.`;
  }
  return undefined;
}

function writeAudit(store: FileAssetStore, projectId: string, input: { asset: AssetRecord; decision: ReviewDecisionName; reviewer: string; note: string; previousState: string; result: "applied" | "refused"; reason?: string }): ReviewAuditEvent {
  const event: ReviewAuditEvent = {
    id: `rev_${randomUUID()}`,
    at: new Date().toISOString(),
    projectId,
    assetId: input.asset.assetId,
    decision: input.decision,
    reviewer: input.reviewer,
    note: input.note,
    previousState: input.previousState,
    result: input.result,
    reason: input.reason,
    approvedSha256: input.decision === "approve" && input.result === "applied" ? input.asset.sha256 : undefined,
  };
  store.appendReviewAudit(projectId, event);
  return event;
}

export interface ReviewCard {
  assetId: string;
  label: string;
  description: string;
  imageUrl: string;
  qcStatus: string;
  generationStatus: string;
  recommendation: "recommended" | "alternative";
  approval: string;
  approvedBy?: string;
  lineage: string;
  observation: string;
  view?: string;
  sources?: string;
  reviewer?: string;
  evidence?: string;
  qcChecklist?: Array<{ item: string; label: string; mustPass: boolean; answer: string; evidence: string; source: string }>;
  eligible?: string;
  fullImageUrl?: string;
  packetId?: string;
  hostNote?: string;
  sha256?: string;
  workflowState?: string;
  studioDisplay?: {
    primaryTitle: string;
    primaryLabel: string;
    automatedQcLine: string;
    reasonLine?: string;
    studioApprovalLine: string;
    cssClass: string;
    qcVerdict: string;
    workflowState: string;
  };
  parentDesignAssetId?: string;
  parentDesignImageUrl?: string;
  cropScreenLeftUrl?: string;
  cropScreenRightUrl?: string;
  markVerificationOutcome?: string;
  showMarkVerification?: boolean;
  userFacingWorkflow?: string;
  automatedAuditLine?: string;
  studioQualification?: {
    status: string;
    allowApprove: boolean;
    allowCreativeAcceptance: boolean;
    hardBlocked: boolean;
    blockerMessage?: string;
    failedItems?: Array<{ item: string; label: string; hardBlock: boolean; evidence: string }>;
    qcEvaluationId?: string;
  };
  entityCode?: string;
  repairLadder?: {
    phase: string;
    completedAttempts: number;
    maxAttempts: number;
    statusLine?: string;
    patchSupported: boolean;
    entries: Array<{ attemptNo: number; assetId: string; repairAction: string; qcVerdict: string }>;
  };
  expressionVisionReeval?: ExpressionVisionReevalDisplay;
  /** v1_detailed batch when a v2_simple re-eval is also shown on the card */
  expressionVisionReevalLegacy?: ExpressionVisionReevalDisplay;
  /** Stored qc.json merged with dynamic expression checklist (when live vision re-QC is absent). */
  expressionStoredQc?: { verdict: string; summary: string; checklist: ExpressionVisionReevalRow[] };
  /** Full Nano Banana prompt from assets/{id}/prompt.txt (shown in Studio only; not sent to QC reviewers). */
  generationPrompt?: string;
}

const KNOWN_OBSERVATIONS: Record<string, string> = {
  "ast_2db486e4-7dab-42b4-a090-4694b46808c4": "Medium-brown skin, oval face, dark-brown eyes, shoulder-length wavy black hair. A mole is on her own left cheek, and a second small mark is also visible on the other cheek.",
  "ast_c1d209fb-c746-472e-a4f2-544c653bc5d0": "The own-left mole is the clearest of the three. Hair is tucked behind her own right ear. The face is not identical to the other two options.",
  "ast_222f3da4-a4fe-4945-8b36-b35f06e9e78a": "Fuller wave ends and a more central part. The own-left mole is smaller, and the face reads slightly softer.",
};

const EXPRESSION_LABELS: Record<string, string> = {
  neutral: "Neutral",
  noticing: "Just noticed",
  looking_down: "Looking down",
  happy: "Happy",
  sad: "Sad",
  angry: "Angry",
  surprised: "Surprised",
};

export function reviewPacket(store: FileAssetStore, projectId: string, project?: ProjectFixture): {
  recommendedAssetId?: string;
  concepts: ReviewCard[];
  views: ReviewCard[];
  expressionsBlocked: boolean;
  expressions: ReviewCard[];
  expressionVisionReevalBanner?: string;
  expressionV2SimpleBanner?: string;
  deliverables: ReviewCard[];
  elementSources: Array<{ role: string; assetId: string; sha256: string }>;
  g1Locked: boolean;
  g1By?: string;
  expressionSetComplete: boolean;
  generationMode: string;
  g1Eligibility?: ReturnType<typeof summarizeG1Eligibility>;
  stageSnapshot?: ProjectStageSnapshot;
} {
  const assets = store.listAssets(projectId);
  const comparisonPath = join(store.projectDir(projectId), "candidate-comparison.json");
  let recommendedAssetId: string | undefined;
  if (projectId === "AARAV_DEMO" && project) {
    try {
      recommendedAssetId = refreshCandidateComparison(store, project).recommendedAssetId;
    } catch {
      // Ranking refresh is best-effort; stored assets remain authoritative.
    }
  } else if (existsSync(comparisonPath)) {
    const parsed = JSON.parse(readFileSync(comparisonPath, "utf8")) as { recommendedAssetId?: string };
    recommendedAssetId = parsed.recommendedAssetId;
  }
  const concepts = assets
    .filter((asset) => asset.deliverableType === "character_design" && asset.lineage !== "stale")
    .sort((left, right) => left.entityCode.localeCompare(right.entityCode) || (left.designOptionId ?? "").localeCompare(right.designOptionId ?? ""))
    .map((asset) => {
      const character = project?.characters.find((item) => item.code === asset.entityCode);
      const base = card(asset, recommendedAssetId, project);
      const copy = designCopy(project, asset);
      const label = character ? `${character.name} — ${copy.label ?? base.label}` : (copy.label ?? base.label);
      return {
        ...base,
        ...copy,
        label,
        entityCode: asset.entityCode,
        generationPrompt: storedGenerationPrompt(store, projectId, asset.assetId),
        evidence: qcEvidence(store, projectId, asset.assetId),
        qcChecklist: qcChecklist(store, projectId, asset.assetId),
      };
    });
  const viewNames = ["front", "three_quarter", "back", "profile"] as const;
  const views = project && isLastLetterProject(projectId)
    ? project.characters.flatMap((character) => viewNames.map((view) => {
        const design = selectedDesign(store, projectId, character.code);
        const asset = design
          ? referenceViewForSlot(store, projectId, character.code, design, view)
          : assets.find((item) => item.deliverableType === "character_reference_sheet" && item.entityCode === character.code && item.view === view && item.lineage !== "stale");
        if (!asset) {
          return { assetId: "", label: `${character.name} — ${view.replaceAll("_", " ")}`, description: "Not generated yet.", imageUrl: "", qcStatus: "missing", generationStatus: "not_generated", recommendation: "alternative" as const, approval: "missing", lineage: "current", observation: "Waiting for Studio-approved design for this character.", view, entityCode: character.code };
        }
        return { ...referenceViewCard(store, projectId, asset, project), label: `${character.name} — ${view.replaceAll("_", " ")}`, entityCode: character.code };
      }))
    : viewNames.map((view) => {
        const asset = assets.filter((item) => item.deliverableType === "character_reference_sheet" && item.view === view && item.lineage !== "stale").at(-1);
        if (!asset) {
          return { assetId: "", label: view.replaceAll("_", " "), description: "Not generated yet.", imageUrl: "", qcStatus: "missing", generationStatus: "not_generated", recommendation: "alternative" as const, approval: "missing", lineage: "current", observation: "Waiting for a QC-pass design to be approved.", view };
        }
        return referenceViewCard(store, projectId, asset, project);
      });
  const g1Eligibility = project && projectId === "AARAV_DEMO"
    ? summarizeG1Eligibility(store, project, project.characters[0]!.code)
    : undefined;
  const stageSnapshot = project && isLastLetterProject(projectId) ? summarizeProjectStages(store, project) : undefined;
  const expressionsBlocked = stageSnapshot
    ? !stageSnapshot.g1Locked
    : project
      ? !referenceLibraryReady(store, project, project.characters[0]!.code).ready
      : views.some((view) => view.approval !== "approved");
  const repairPath = join(store.projectDir(projectId), "expression-repair-plan.json");
  const repairs = existsSync(repairPath) ? JSON.parse(readFileSync(repairPath, "utf8")) as { jobs?: Array<{ assetId: string; submitted: boolean; plan: { action: string; reason: string }; correction: string }> } : { jobs: [] };
  const expressionIds = project
    ? requiredExpressions(project, project.characters.find((item) => item.code === assets[0]?.entityCode) ?? project.characters[0]!).map((item) => item.id)
    : ["neutral", "noticing", "looking_down"];
  const visionProjectDir = isLastLetterProject(projectId) ? resolveExpressionVisionReevalProjectDir(store.root, projectId) : null;
  const visionReevalByAsset = visionProjectDir ? loadExpressionVisionReevalByAsset(visionProjectDir) : null;
  const visionV2ByAsset = visionProjectDir ? loadExpressionV2SimpleReevalByAsset(visionProjectDir) : null;
  const visionBatchMeta = visionProjectDir ? loadExpressionVisionBatchMeta(visionProjectDir) : null;
  const visionV2Meta = visionProjectDir ? loadExpressionV2SimpleBatchMeta(visionProjectDir) : null;
  const expressionAssets = assets
    .filter((item) => item.deliverableType === "expression_set")
    .sort((left, right) => left.view?.localeCompare(right.view ?? "") || left.createdAt.localeCompare(right.createdAt));
  const expressions = expressionAssets.length
    ? expressionAssets.map((asset) => {
      const cardForAsset = expressionCard(store, projectId, asset, project, repairs.jobs?.find((job) => job.assetId === asset.assetId), visionReevalByAsset, visionV2ByAsset);
      const siblings = expressionAssets.filter((item) => item.view === asset.view);
      const role = siblings.length < 2 ? "" : siblings.some((item) => item.assetId === asset.parentAssetId) ? "repair" : "original";
      return { ...cardForAsset, label: role ? `${cardForAsset.label} (${role})` : cardForAsset.label };
    })
    : expressionIds.map((view) => ({ assetId: "", label: EXPRESSION_LABELS[view] ?? view, description: "Not generated.", imageUrl: "", qcStatus: "missing", generationStatus: "not_generated", recommendation: "alternative" as const, approval: "missing", lineage: "current", observation: "This expression has no stored image.", view }));
  const deliverables = assets
    .filter((asset) => !["character_design", "character_reference_sheet", "expression_set"].includes(asset.deliverableType))
    .map((asset) => card(asset, undefined, project));
  let elementSources: Array<{ role: string; assetId: string; sha256: string }> = [];
  const elementDir = join(store.projectDir(projectId), "element-sources");
  if (existsSync(elementDir)) {
    for (const name of readdirSync(elementDir)) {
      if (!name.endsWith(".json")) continue;
      const body = JSON.parse(readFileSync(join(elementDir, name), "utf8")) as { sources?: Array<{ role: string; assetId: string; sha256?: string }> };
      elementSources = body.sources?.map((source) => ({ role: source.role, assetId: source.assetId, sha256: source.sha256 ?? "" })) ?? elementSources;
    }
  }
  const g1Path = join(store.projectDir(projectId), "g1.json");
  const g1Raw = existsSync(g1Path) ? JSON.parse(readFileSync(g1Path, "utf8")) as { locked?: boolean; by?: string; channel?: string; assetIds?: string[] } : undefined;
  const g1 = g1Raw?.locked === true && g1Raw.channel === "studio" && g1Raw.by && g1Raw.assetIds?.length
    ? { locked: true as const, channel: "studio" as const, by: g1Raw.by, assetIds: g1Raw.assetIds, qcChanged: false as const }
    : undefined;
  const manifestPath = join(store.projectDir(projectId), "expression-manifest.json");
  const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) as { unresolved?: string[]; requested?: string[] } : undefined;
  const expressionSetComplete = Boolean(manifest && manifest.requested && manifest.requested.length > 0 && (manifest.unresolved ?? []).length === 0);
  const modePath = join(store.projectDir(projectId), "generation-mode.json");
  const generationMode = existsSync(modePath) ? String((JSON.parse(readFileSync(modePath, "utf8")) as { mode?: string }).mode ?? "unrecorded") : "unrecorded";
  const expressionV2SimpleBanner = visionV2Meta ? expressionV2SimpleBatchBanner(visionV2Meta) : undefined;
  const expressionVisionReevalBanner = visionBatchMeta && !visionV2Meta
    ? expressionVisionBatchBanner(
      visionBatchMeta.batchId,
      visionBatchMeta.createdAt,
      visionBatchMeta.model,
      { pass: visionBatchMeta.verdicts.pass, fail: visionBatchMeta.verdicts.fail },
    )
    : visionBatchMeta && visionV2Meta
      ? expressionVisionBatchBanner(
        visionBatchMeta.batchId,
        visionBatchMeta.createdAt,
        visionBatchMeta.model,
        { pass: visionBatchMeta.verdicts.pass, fail: visionBatchMeta.verdicts.fail },
      )
      : undefined;
  const g1Locked = project && g1 ? g1LocksDownstreamProduction(store, project, g1) : g1?.locked === true;
  return { recommendedAssetId, concepts, views, expressionsBlocked, expressions, expressionVisionReevalBanner, expressionV2SimpleBanner, deliverables, elementSources, g1Locked, g1By: g1Locked ? g1?.by : undefined, expressionSetComplete, generationMode, g1Eligibility, stageSnapshot };
}

function expressionCard(
  store: FileAssetStore,
  projectId: string,
  asset: AssetRecord,
  project?: ProjectFixture,
  repair?: { submitted: boolean; plan: { action: string; reason: string }; correction: string },
  visionReevalByAsset?: Map<string, StoredExpressionVisionReeval> | null,
  visionV2ByAsset?: Map<string, StoredExpressionVisionReeval> | null,
): ReviewCard {
  const effective = readEffectiveQcReport(store.projectDir(projectId), asset.assetId);
  const report = effective?.report;
  const evaluation = readQcEvaluation(store.projectDir(projectId), asset.assetId);
  const eligibility = productionEligibility({ asset, evaluation, requireHumanApproval: true });
  const host = reviewerHostStatus();
  const live = project ? liveExpressionPacket(store, projectId, project, asset) : undefined;
  const technical = (report?.answers ?? []).filter((answer) => ["image_readable", "aspect_ratio", "not_blank", "no_unwanted_text", "no_watermark", "colour_match", "format"].includes(answer.item));
  const semantic = (report?.answers ?? []).filter((answer) => !technical.includes(answer));
  const evidence = [
    live ? `Packet ${live.packetId}. ${live.colour}` : "",
    technical.length ? `Technical: ${technical.map((answer) => `${answer.item} ${answer.answer}`).join("; ")}.` : "Technical: no stored technical answers.",
    semantic.length ? `Semantic: ${semantic.map((answer) => `${answer.item} ${answer.answer}. ${answer.evidence}`).join(" ")}` : "Semantic: no stored independent answers.",
    live?.missing.length ? `Checklist items with no stored answer: ${live.missing.join(", ")}.` : "",
    repair ? (repair.submitted ? `Repair request submitted. ${repair.correction}` : `Repair prepared, not submitted. Next step ${repair.plan.action}. ${repair.correction}`) : "",
  ].filter(Boolean).join(" ");
  const storedV2 = visionV2ByAsset?.get(asset.assetId);
  const storedV1 = visionReevalByAsset?.get(asset.assetId);
  const primaryStored = storedV2 ?? storedV1;
  const expressionVisionReeval = primaryStored && project
    ? buildExpressionVisionReevalDisplay(store, projectId, project, asset, primaryStored)
    : undefined;
  const expressionVisionReevalLegacy = storedV2 && storedV1 && project
    ? buildExpressionVisionReevalDisplay(store, projectId, project, asset, storedV1)
    : undefined;
  const storedChecklistRows = !expressionVisionReeval && project
    ? buildExpressionChecklistRows(store, projectId, project, asset, report)
    : undefined;
  const expressionStoredQc = storedChecklistRows
    ? {
      verdict: report?.verdict ?? asset.qcStatus,
      summary: summarizeExpressionChecklistFailure(storedChecklistRows, report?.verdict ?? asset.qcStatus),
      checklist: storedChecklistRows,
    }
    : undefined;
  const studioDisplay = deriveStudioAssetDisplay({ asset, report, evaluation, markVerification: null });
  return {
    ...card(asset, undefined, project),
    label: EXPRESSION_LABELS[asset.view ?? ""] ?? asset.view ?? "expression",
    generationPrompt: storedGenerationPrompt(store, projectId, asset.assetId),
    sources: asset.referenceAssetIds.join(", ") || "none",
    reviewer: expressionVisionReeval
      ? `${expressionVisionReeval.model} vision re-QC ${expressionVisionReeval.reevalVerdict}; stored qc.json ${expressionVisionReeval.authoritativeVerdict}`
      : `${report?.reviewer ?? "not recorded"}; independent host ${host.state}`,
    evidence,
    eligible: eligibility.productionEligible ? "eligible" : `not eligible. ${eligibility.reason}`,
    fullImageUrl: `/assets/${asset.assetId}/image.png`,
    packetId: expressionVisionReeval?.reevalId ?? live?.packetId,
    hostNote: expressionVisionReeval?.summary ?? expressionStoredQc?.summary ?? (host.state === "reviewer_unavailable" ? host.reason : undefined),
    qcStatus: studioDisplay.primaryLabel,
    studioDisplay: {
      primaryTitle: studioDisplay.primaryTitle,
      primaryLabel: studioDisplay.primaryLabel,
      automatedQcLine: studioDisplay.automatedQcLine,
      reasonLine: studioDisplay.reasonLine,
      studioApprovalLine: studioDisplay.studioApprovalLine,
      cssClass: studioDisplay.cssClass,
      qcVerdict: String(studioDisplay.qcVerdict),
      workflowState: String(studioDisplay.workflowState),
    },
    expressionVisionReeval,
    expressionVisionReevalLegacy,
    expressionStoredQc,
  };
}

function liveExpressionPacket(store: FileAssetStore, projectId: string, project: ProjectFixture, asset: AssetRecord): { packetId: string; missing: string[]; colour: string } | undefined {
  try {
    const bytes = store.readBytes(asset);
    const shot = project.shots.find((item) => item.characterCodes.includes(asset.entityCode));
    const references = asset.referenceAssetIds.map((assetId) => {
      const reference = store.getAsset(projectId, assetId);
      return {
        assetId,
        sha256: reference.sha256,
        role: "character_identity",
        approved: reference.approval.state === "approved",
        lineage: reference.lineage,
        deliverableType: reference.deliverableType,
        view: reference.view,
      };
    });
    const checklist = buildImageChecklist({
      deliverableType: asset.deliverableType,
      project,
      entityCode: asset.entityCode,
      shotCode: shot?.code,
      expressionId: asset.view,
      references,
    });
    const measured = measureImage(bytes, asset.mimeType);
    const lab = measured.colour?.lab;
    const colour = lab
      ? `Lab ${lab.L.toFixed(0)},${lab.a.toFixed(0)},${lab.b.toFixed(0)}, ${measured.colour?.colourTemperature}. No scene key, so colour compliance is not claimed.`
      : "Colour statistics were not decoded.";
    const technical = technicalChecks({ measured, aspectRatio: "3:4", sceneMean: null });
    const packet = buildIndependentPacket({
      asset: {
        assetId: asset.assetId,
        deliverableType: asset.deliverableType,
        width: asset.width,
        height: asset.height,
        mimeType: asset.mimeType,
        sha256: asset.sha256,
        inputsHash: asset.inputsHash,
        lineage: asset.lineage,
        revision: asset.revision,
      },
      references,
      checklist,
      technical,
      images: [{ label: `generated-${asset.deliverableType}`, mimeType: asset.mimeType }],
    });
    buildReviewerPayload({
      packet,
      images: [
        { role: "target", label: asset.view ?? "expression", assetId: asset.assetId, mimeType: asset.mimeType, bytes },
        ...references.filter((reference) => reference.approved).map((reference) => {
          const stored = store.getAsset(projectId, reference.assetId);
          return { role: "reference" as const, label: stored.view ?? stored.deliverableType, assetId: stored.assetId, mimeType: stored.mimeType, bytes: store.readBytes(stored) };
        }),
      ],
    });
    const answered = new Set(JSON.parse(readFileSync(join(store.projectDir(projectId), "assets", asset.assetId, "qc.json"), "utf8")).answers.map((answer: { item: string }) => answer.item));
    return { packetId: packet.packetId, missing: checklist.filter((item) => item.checkable && !answered.has(item.item)).map((item) => item.item), colour };
  } catch {
    return undefined;
  }
}

function designCopy(project: ProjectFixture | undefined, asset: AssetRecord): { label?: string; description?: string } {
  const character = project?.characters.find((item) => item.code === asset.entityCode) ?? project?.characters[0];
  if (!character || !asset.designOptionId) return {};
  const option = designOptionsFor(character).find((item) => item.id === asset.designOptionId);
  if (!option) return {};
  return { label: option.label, description: option.variation };
}

const QC_LABELS: Record<string, string> = {
  image_readable: "Technical: image readable",
  aspect_ratio: "Technical: aspect ratio",
  not_blank: "Technical: not blank",
  no_unwanted_text: "Technical: no unwanted text",
  no_watermark: "Technical: no watermark",
  age_appearance: "Age",
  body_proportions: "Build",
  skin_tone: "Skin tone",
  eye_colour: "Eyes",
  hair_style: "Hair",
  mark_side: "Own-right eyebrow scar",
  identity_matches_reference: "Identity matches reference",
  view_consistency: "View consistency",
};

function qcChecklist(store: FileAssetStore, projectId: string, assetId: string): ReviewCard["qcChecklist"] {
  const effective = readEffectiveQcReport(store.projectDir(projectId), assetId);
  if (!effective) return undefined;
  const report = effective.report;
  return report.answers.map((answer) => ({
    item: answer.item,
    label: QC_LABELS[answer.item] ?? answer.item.replaceAll("_", " "),
    mustPass: answer.mustPass,
    answer: answer.answer,
    evidence: answer.evidence,
    source: answer.source,
  }));
}

function qcEvidence(store: FileAssetStore, projectId: string, assetId: string): string | undefined {
  const path = join(store.projectDir(projectId), "assets", assetId, "qc.json");
  if (!existsSync(path)) return undefined;
  const report = JSON.parse(readFileSync(path, "utf8")) as QcReport;
  const failed = report.answers.filter((answer) => answer.mustPass && answer.answer !== "pass");
  if (!failed.length) return "Required checks passed.";
  return failed.map((answer) => `${answer.item}: ${answer.answer}. ${answer.evidence}`).join(" ");
}

function storedPromptExcerpt(store: FileAssetStore, projectId: string, assetId: string): string | undefined {
  const full = storedGenerationPrompt(store, projectId, assetId);
  if (!full) return undefined;
  if (full.length <= 240) return full;
  return `${full.slice(0, 237)}...`;
}

function storedGenerationPrompt(store: FileAssetStore, projectId: string, assetId: string): string | undefined {
  const path = join(store.projectDir(projectId), "assets", assetId, "prompt.txt");
  if (!existsSync(path)) return undefined;
  const text = readFileSync(path, "utf8").trim();
  return text.length ? text : undefined;
}

function referenceViewCard(store: FileAssetStore, projectId: string, asset: AssetRecord, project?: ProjectFixture): ReviewCard {
  const report = readEffectiveQcReport(store.projectDir(projectId), asset.assetId)?.report;
  const evaluation = readQcEvaluation(store.projectDir(projectId), asset.assetId);
  const markVerification = readLatestIdentityMarkVerification(store.projectDir(projectId), asset);
  const supplementalVision = readSupplementalVisionHint(store.projectDir(projectId), asset.assetId);
  const aarav = isAaravReferenceSheet(projectId, asset);
  const presentation = aarav
    ? aaravReferencePresentation({ asset, report, evaluation, markVerification, supplementalVision })
    : undefined;
  const studioDisplay = presentation?.studioDisplay ?? deriveStudioAssetDisplay({ asset, report, evaluation, markVerification, supplementalVision });
  const host = reviewerHostStatus();
  const parentId = asset.parentAssetId ?? asset.referenceAssetIds[0];
  return {
    ...card(asset, undefined, project),
    label: asset.view ? asset.view.replaceAll("_", " ") : asset.deliverableType,
    entityCode: asset.entityCode,
    generationPrompt: storedGenerationPrompt(store, projectId, asset.assetId),
    description: storedPromptExcerpt(store, projectId, asset.assetId) ?? card(asset, undefined, project).description,
    qcStatus: studioDisplay.primaryLabel,
    studioDisplay: {
      primaryTitle: studioDisplay.primaryTitle,
      primaryLabel: studioDisplay.primaryLabel,
      automatedQcLine: studioDisplay.automatedQcLine,
      reasonLine: studioDisplay.reasonLine,
      studioApprovalLine: studioDisplay.studioApprovalLine,
      cssClass: studioDisplay.cssClass,
      qcVerdict: String(studioDisplay.qcVerdict),
      workflowState: String(studioDisplay.workflowState),
    },
    workflowState: presentation?.userFacingWorkflow ?? String(studioDisplay.workflowState),
    userFacingWorkflow: presentation?.userFacingWorkflow,
    automatedAuditLine: presentation?.automatedAuditLine,
    qcChecklist: qcChecklist(store, projectId, asset.assetId),
    evidence: presentation?.observation ?? identityObservationSummary(report, evaluation),
    observation: presentation?.observation ?? identityObservationSummary(report, evaluation),
    hostNote: !aarav && studioDisplay.primaryLabel === "pending" && host.state === "reviewer_unavailable"
      ? `Stored qc.json verdict is ${asset.qcStatus} with workflow ${asset.workflowState ?? "clear"}. ${host.reason} Re-run vision QC (authorized) to judge identity; historical images are unchanged.`
      : aarav ? undefined : host.state === "reviewer_unavailable" ? host.reason : undefined,
    reviewer: report?.reviewer ?? "not recorded",
    fullImageUrl: `/assets/${asset.assetId}/image.png`,
    parentDesignAssetId: parentId,
    parentDesignImageUrl: parentId ? `/assets/${parentId}/image.png` : undefined,
    cropScreenLeftUrl: `/assets/${asset.assetId}/crops/screen-left.png`,
    cropScreenRightUrl: `/assets/${asset.assetId}/crops/screen-right.png`,
    markVerificationOutcome: markVerification?.outcome,
    showMarkVerification: !isAaravReferenceSheet(projectId, asset) && studioDisplay.primaryLabel === "human_verification_required",
    ...(project && isLastLetterProject(projectId)
      ? (() => {
          const qual = referenceViewStudioQualification(store, project, asset);
          if (qual.status === "blocked_hard_failure" && asset.view) {
            ensureRepairLadderForSlot(store, projectId, asset.entityCode, asset.view);
          }
          return {
            studioQualification: {
              status: qual.status,
              allowApprove: qual.status === "qc_passed" && asset.approval.state !== "approved",
              allowCreativeAcceptance: qual.status === "qc_failed" && qual.creativeFailed.length > 0 && asset.approval.state !== "approved",
              hardBlocked: qual.status === "blocked_hard_failure" || qual.status === "needs_revision",
              blockerMessage: qual.blockerMessage,
              failedItems: qual.failed.map((row) => ({ item: row.item, label: row.label, hardBlock: row.hardBlock, evidence: row.evidence })),
              qcEvaluationId: qual.evaluation?.packetId,
            },
            repairLadder: (() => {
              const ladder = loadLadderForAsset(store.projectDir(projectId), asset);
              if (!ladder) return undefined;
              return {
                phase: ladder.phase,
                completedAttempts: ladder.completedAttempts,
                maxAttempts: ladder.maxAttempts,
                statusLine: repairStatusLine(ladder),
                patchSupported: ladder.patchSupported,
                entries: ladder.entries.map((entry) => ({
                  attemptNo: entry.attemptNo,
                  assetId: entry.assetId,
                  repairAction: entry.repairAction,
                  qcVerdict: entry.qcVerdict,
                })),
              };
            })(),
          };
        })()
      : {}),
  };
}

function card(asset: AssetRecord, recommendedAssetId: string | undefined, project?: ProjectFixture): ReviewCard {
  const character = project?.characters.find((item) => item.code === asset.entityCode) ?? project?.characters[0];
  const option = character && asset.designOptionId
    ? designOptionsFor(character).find((item) => item.id === asset.designOptionId)
    : DESIGN_OPTIONS.find((item) => item.id === asset.designOptionId);
  return {
    assetId: asset.assetId,
    label: asset.deliverableType === "character_reference_sheet" && asset.view
      ? asset.view.replaceAll("_", " ")
      : option?.label ?? asset.view ?? asset.designOptionId ?? asset.deliverableType,
    description: option?.variation ?? `${asset.deliverableType} ${asset.view ?? ""}`.trim(),
    imageUrl: `/assets/${asset.assetId}/image.png`,
    qcStatus: asset.qcStatus,
    generationStatus: asset.providerCallId ? "succeeded" : "recorded",
    recommendation: asset.assetId === recommendedAssetId ? "recommended" : "alternative",
    approval: asset.approval.state,
    approvedBy: asset.approval.by,
    lineage: asset.lineage,
    entityCode: asset.entityCode,
    generationPrompt: undefined,
    observation: KNOWN_OBSERVATIONS[asset.assetId] ?? "No separate identity observation is recorded. QC did not judge the face.",
    view: asset.view,
    sha256: asset.sha256,
    workflowState: asset.workflowState ?? "clear",
  };
}
