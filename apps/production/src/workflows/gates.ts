import { imagedCharacters } from "../look/cast.ts";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readEffectiveQcReport } from "../qc/authoritative-qc.ts";
import { humanVerificationPendingForAsset } from "../review/identity-mark-verification.ts";
import { referenceViewCountsForG1 } from "../qc/view-qualification.ts";
import { requiredExpressions } from "../look/brief.ts";
import type { AssetRecord, ProjectFixture, QcReport } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { frozenDesignAssetId } from "../qc/prj-1147-approved-designs.ts";

const VIEWS = ["front", "three_quarter", "back", "profile"] as const;

/** Reference views required for look-dev (Blue Hour uses true left/right profiles). */
export function referenceViewsForProject(project: ProjectFixture): readonly string[] {
  if (project.referenceViews?.length) return project.referenceViews;
  if (project.projectId === "THE_BLUE_HOUR") {
    return ["front", "three_quarter", "profile_left", "profile_right", "back"];
  }
  return VIEWS;
}

export function isLastLetterProject(projectId: string): boolean {
  return projectId === "THE_LAST_LETTER";
}

/** All four reference views for this character: gate passed and Studio-approved. */
export function characterReferenceGateComplete(store: FileAssetStore, project: ProjectFixture, characterCode: string): boolean {
  const design = selectedDesign(store, project.projectId, characterCode, project);
  if (!design) return false;
  const views = sheetViews(store, project.projectId, characterCode, design, project);
  if (views.length !== referenceViewsForProject(project).length) return false;
  return views.every((view) => referenceViewGateQualifies(store, project, view) && lookDevAssetAccepted(store, project, view));
}

function recordLastLetterG1IfReady(store: FileAssetStore, project: ProjectFixture, reviewer: string): boolean {
  if (lookDevHumanGate(project) === "g1_only") return false;
  if (!isLastLetterProject(project.projectId)) return false;
  if (imagedCharacters(project).some((character) => !characterReferenceGateComplete(store, project, character.code))) return false;
  const assetIds: string[] = [];
  for (const character of imagedCharacters(project)) {
    const design = selectedDesign(store, project.projectId, character.code, project)!;
    assetIds.push(...sheetViews(store, project.projectId, character.code, design, project).map((view) => view.assetId));
  }
  const existing = readG1(store, project.projectId);
  if (existing) {
    const set = new Set(existing.assetIds);
    return assetIds.length === existing.assetIds.length && assetIds.every((id) => set.has(id));
  }
  const record: G1Record = { locked: true, channel: "studio", by: reviewer, assetIds, qcChanged: false };
  writeFileSync(join(store.projectDir(project.projectId), "g1.json"), JSON.stringify(record, null, 2));
  return true;
}
const TECHNICAL = ["image_readable", "aspect_ratio", "not_blank", "no_unwanted_text", "no_watermark"];

function isAaravReferenceAsset(projectId: string, asset: AssetRecord): boolean {
  return projectId === "AARAV_DEMO" && asset.entityCode === "AARAV" && asset.deliverableType === "character_reference_sheet";
}

/** Hard technical checks only — independent of automated visual/identity verdict. */
export function technicalQualifiesFromReport(report: QcReport | undefined): boolean {
  if (!report) return false;
  for (const item of TECHNICAL) {
    const row = report.answers.find((answer) => answer.item === item);
    if (!row || (row.mustPass && row.answer !== "pass")) return false;
  }
  return true;
}

export function technicalQualifies(store: FileAssetStore, asset: AssetRecord): boolean {
  if (asset.lineage !== "current") return false;
  return technicalQualifiesFromReport(readQcReport(store, asset));
}

/** Gate qualification for a reference view before Studio approval or G1. */
export function referenceViewGateQualifies(store: FileAssetStore, project: ProjectFixture, asset: AssetRecord): boolean {
  if (isAaravReferenceAsset(project.projectId, asset)) return technicalQualifies(store, asset);
  if (isLastLetterProject(project.projectId) && asset.deliverableType === "character_reference_sheet") {
    return referenceViewCountsForG1(store, project, asset);
  }
  return qcQualifies(store, asset);
}

export interface G1Record {
  locked: true;
  channel: "studio";
  by: string;
  assetIds: string[];
  qcChanged: false;
}

export function lookDevHumanGate(project: ProjectFixture): "per_asset" | "g1_only" {
  return project.lookDevApprovalGate ?? "per_asset";
}

/** Look-dev asset accepted for downstream gates (QC pass; Studio approval only when per_asset). */
export function lookDevAssetAccepted(store: FileAssetStore, project: ProjectFixture, asset: AssetRecord): boolean {
  if (asset.lineage !== "current") return false;
  if (asset.workflowState === "needs_person") return false;
  if (lookDevHumanGate(project) === "g1_only") {
    if (asset.deliverableType === "character_reference_sheet") return referenceViewGateQualifies(store, project, asset);
    return qcQualifies(store, asset);
  }
  return isStudioApproval(asset);
}

/** Studio human approval that still matches the asset bytes (when hash was recorded). */
export function isStudioApproval(asset: AssetRecord): boolean {
  if (asset.lineage !== "current") return false;
  if (asset.approval.state !== "approved" || asset.approval.channel !== "studio") return false;
  const bound = asset.approval.approvedSha256;
  if (bound && bound !== asset.sha256) return false;
  return true;
}

export function studioApprovalHashMismatch(asset: AssetRecord): boolean {
  return asset.approval.state === "approved"
    && asset.approval.channel === "studio"
    && Boolean(asset.approval.approvedSha256)
    && asset.approval.approvedSha256 !== asset.sha256;
}

export function readQcReport(store: FileAssetStore, asset: AssetRecord): QcReport | undefined {
  return readEffectiveQcReport(store.projectDir(asset.projectId), asset.assetId)?.report;
}

/** Independent QC pass with technical answers stored and no unresolved required item. */
export function qcQualifies(store: FileAssetStore, asset: AssetRecord): boolean {
  if (asset.qcStatus !== "pass" || asset.workflowState === "needs_person" || asset.lineage !== "current") return false;
  const report = readQcReport(store, asset);
  if (!report || report.verdict !== "pass") return false;
  const answers = report.answers ?? [];
  if (answers.some((answer) => answer.mustPass && (answer.answer === "fail" || answer.answer === "not_visible"))) return false;
  const answered = new Set(answers.map((answer) => answer.item));
  return TECHNICAL.every((item) => answered.has(item));
}

export function selectedDesign(store: FileAssetStore, projectId: string, characterCode: string, project?: ProjectFixture): AssetRecord | undefined {
  // The design freeze (written by design selection, confirmed at G1) decides for every project; the legacy
  // PRJ_1147 id table is only a fallback inside frozenDesignAssetId.
  {
    const frozenId = frozenDesignAssetId(characterCode, store.projectDir(projectId));
    if (frozenId) {
      try {
        const frozen = store.getAsset(projectId, frozenId);
        if (frozen.deliverableType === "character_design" && frozen.entityCode === characterCode && frozen.lineage === "current") {
          return frozen;
        }
      } catch {
        // fall through to gate selection
      }
    }
  }
  const gate = project ? lookDevHumanGate(project) : "per_asset";
  const passing = store
    .listAssets(projectId)
    .filter((asset) => asset.entityCode === characterCode && asset.deliverableType === "character_design" && asset.lineage === "current")
    .filter((asset) => qcQualifies(store, asset));
  if (gate === "g1_only") {
    const studioPass = passing.filter((asset) => isStudioApproval(asset));
    const pool = studioPass.length ? studioPass : passing;
    return pool.sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0];
  }
  return passing.filter((asset) => isStudioApproval(asset)).at(-1);
}

/** Newest authoritative reference row for a view slot (prefers QC pass, then latest createdAt). */
export function referenceViewForSlot(store: FileAssetStore, projectId: string, characterCode: string, design: AssetRecord, view: string): AssetRecord | undefined {
  const candidates = store
    .listAssets(projectId)
    .filter(
      (item) => item.deliverableType === "character_reference_sheet"
        && item.entityCode === characterCode
        && item.view === view
        && item.lineage === "current"
        && (item.parentAssetId === design.assetId || item.referenceAssetIds.includes(design.assetId)),
    );
  if (!candidates.length) return undefined;
  const passing = candidates.filter((item) => item.qcStatus === "pass");
  const pool = passing.length ? passing : candidates;
  return pool.sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0];
}

export function sheetViews(store: FileAssetStore, projectId: string, characterCode: string, design: AssetRecord, project?: ProjectFixture): AssetRecord[] {
  const viewsRequired = project ? referenceViewsForProject(project) : VIEWS;
  const found: AssetRecord[] = [];
  for (const view of viewsRequired) {
    const asset = referenceViewForSlot(store, projectId, characterCode, design, view);
    if (!asset) return [];
    found.push(asset);
  }
  return found;
}

export function readG1(store: FileAssetStore, projectId: string): G1Record | undefined {
  const path = join(store.projectDir(projectId), "g1.json");
  if (!existsSync(path)) return undefined;
  const parsed = JSON.parse(readFileSync(path, "utf8")) as Partial<G1Record>;
  if (parsed.locked !== true || parsed.channel !== "studio" || !parsed.by || !parsed.assetIds?.length) return undefined;
  return { locked: true, channel: "studio", by: parsed.by, assetIds: parsed.assetIds, qcChanged: false };
}

export function referenceLibraryReady(store: FileAssetStore, project: ProjectFixture, characterCode: string): { ready: true; design: AssetRecord; views: AssetRecord[] } | { ready: false; reason: string } {
  const design = selectedDesign(store, project.projectId, characterCode, project);
  if (!design) {
    const reason = lookDevHumanGate(project) === "g1_only"
      ? "Expressions stay blocked. No QC-passed character design is available for this character."
      : "Expressions stay blocked. A QC-passed design has not been selected in the review page. A scripted approval does not count.";
    return { ready: false, reason };
  }
  const requiredViews = referenceViewsForProject(project);
  const views = sheetViews(store, project.projectId, characterCode, design, project);
  // Opt-in (e.g. EROS_REFERENCE_ANCHOR_VIEWS=front,three_quarter): identity anchors must pass QC; other
  // views are used only when they pass. A profile that keeps failing ("profile where needed") then does
  // not block expressions and costumes, and a failed view is never sent as a reference.
  const anchors = (process.env.EROS_REFERENCE_ANCHOR_VIEWS ?? "").split(",").map((v) => v.trim()).filter(Boolean);
  if (anchors.length && lookDevHumanGate(project) === "g1_only") {
    const passing = views.filter((view) => referenceViewGateQualifies(store, project, view));
    const missing = anchors.filter((anchor) => !passing.some((view) => view.view === anchor));
    if (missing.length) {
      return { ready: false, reason: `Anchor reference view(s) ${missing.join(", ")} are not a QC pass.` };
    }
    return { ready: true, design, views: passing };
  }
  if (views.length !== requiredViews.length) {
    return {
      ready: false,
      reason: `Expressions stay blocked. ${requiredViews.length} reference views are required; only ${views.length} are stored for the selected design.`,
    };
  }
  for (const view of views) {
    if (!isAaravReferenceAsset(project.projectId, view) && humanVerificationPendingForAsset(store, project.projectId, view)) {
      return { ready: false, reason: `${view.view} awaits human identity verification before G1 or expressions.` };
    }
    if (!referenceViewGateQualifies(store, project, view)) {
      return { ready: false, reason: isAaravReferenceAsset(project.projectId, view)
        ? `${view.view} failed hard technical validation and needs repair.`
        : `${view.view} is not a QC pass. A failed, not_visible, or needs_person view blocks G1 and expressions.` };
    }
    if (lookDevHumanGate(project) === "per_asset" && !isStudioApproval(view)) {
      return { ready: false, reason: `${view.view} has no Studio approval. Automated QC does not approve the reference library.` };
    }
  }
  if (lookDevHumanGate(project) === "g1_only") {
    if (isLastLetterProject(project.projectId)) {
      const allRefs = imagedCharacters(project).every((character) => characterReferenceGateComplete(store, project, character.code));
      if (!allRefs) {
        return { ready: false, reason: "Every character must complete reference QC gates before expressions." };
      }
    }
    return { ready: true, design, views };
  }
  const g1 = readG1(store, project.projectId);
  if (!g1) return { ready: false, reason: "G1 is not recorded. Expression generation stays blocked." };
  const ids = new Set(g1.assetIds);
  if (views.some((view) => !ids.has(view.assetId))) return { ready: false, reason: "The stored G1 record does not match the current reference views." };
  if (isLastLetterProject(project.projectId) && g1.assetIds.length < project.characters.length * VIEWS.length) {
    return { ready: false, reason: "Project G1 is incomplete for The Last Letter (all character reference views must be included)." };
  }
  return { ready: true, design, views };
}

/** Writes G1 for per_asset projects. Under g1_only only {@link recordLookDevG1IfReady} may write the final look-dev G1. */
export function recordStudioG1IfReady(store: FileAssetStore, project: ProjectFixture, characterCode: string, reviewer: string): boolean {
  if (lookDevHumanGate(project) === "g1_only") return false;
  if (isLastLetterProject(project.projectId)) return recordLastLetterG1IfReady(store, project, reviewer);
  const design = selectedDesign(store, project.projectId, characterCode, project);
  if (!design) return false;
  const views = sheetViews(store, project.projectId, characterCode, design);
  if (views.length !== VIEWS.length) return false;
  if (views.some((view) => {
    if (!isAaravReferenceAsset(project.projectId, view) && humanVerificationPendingForAsset(store, project.projectId, view)) return true;
    if (!referenceViewGateQualifies(store, project, view)) return true;
    if (lookDevHumanGate(project) === "per_asset") return !isStudioApproval(view);
    return !referenceViewGateQualifies(store, project, view);
  })) return false;
  const record: G1Record = { locked: true, channel: "studio", by: reviewer, assetIds: views.map((view) => view.assetId), qcChanged: false };
  writeFileSync(join(store.projectDir(project.projectId), "g1.json"), JSON.stringify(record, null, 2));
  return true;
}

/** Costume generation waits until every required expression is a QC pass and a Studio approval. */
export function costumeApprovalBlock(store: FileAssetStore, project: ProjectFixture, characterCode: string): string | undefined {
  const character = project.characters.find((item) => item.code === characterCode);
  if (!character) return `Costume stays blocked. ${characterCode} is not in this project.`;
  if (!project.expressions?.length && project.worldHandoffBinding) {
    return undefined;
  }
  // With anchor views configured, costumes are made from the approved sheet (design + passing views);
  // an expression that still needs repair must not block the character's costume.
  if ((process.env.EROS_REFERENCE_ANCHOR_VIEWS ?? "").trim()) return undefined;
  const assets = store.listAssets(project.projectId).filter((asset) => asset.deliverableType === "expression_set" && asset.entityCode === characterCode && asset.lineage === "current");
  for (const expression of requiredExpressions(project, character)) {
    const newest = assets.filter((asset) => asset.view === expression.id).sort((left, right) => left.createdAt.localeCompare(right.createdAt)).at(-1);
    if (!newest || !qcQualifies(store, newest)) return `Costume stays blocked. ${expression.id} is not a QC pass.`;
    if (lookDevHumanGate(project) === "per_asset" && !isStudioApproval(newest)) {
      return `Costume stays blocked. ${expression.id} has no Studio approval. A scripted approval does not approve an expression.`;
    }
  }
  return undefined;
}

export function sheetStartBlock(store: FileAssetStore, projectId: string, identity: AssetRecord, project?: ProjectFixture): string | undefined {
  if (identity.deliverableType !== "character_design") return "The reference sheet needs the selected character design.";
  if (identity.approval.state === "rejected") return `The reference sheet was not started. ${identity.assetId} is rejected.`;
  if (studioApprovalHashMismatch(identity)) return `The reference sheet was not started. ${identity.assetId} Studio approval no longer matches the image hash.`;
  const gate = project ? lookDevHumanGate(project) : "per_asset";
  if (!isStudioApproval(identity)) {
    if (gate === "g1_only" && qcQualifies(store, identity)) {
      // Automatic look-dev path: QC pass selects the design without per-image Studio approval.
    } else {
      return `The reference sheet was not started. ${identity.assetId} has no Studio selection. A scripted approval does not select a design.`;
    }
  }
  if (!qcQualifies(store, identity)) return `The reference sheet was not started. ${identity.assetId} is QC ${identity.qcStatus}, workflow ${identity.workflowState ?? "clear"}. A failed or unresolved design cannot qualify.`;
  return undefined;
}
