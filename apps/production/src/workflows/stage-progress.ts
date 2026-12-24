import { imagedCharacters } from "../look/cast.ts";
import type { ProjectFixture } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { characterReferenceGateComplete, isLastLetterProject, lookDevHumanGate, readG1, qcQualifies, referenceLibraryReady, selectedDesign, sheetViews, technicalQualifies } from "./gates.ts";
import { g1LocksDownstreamProduction, readLookDevPackageSummary } from "./lookdev-package.ts";
import { requiredExpressions } from "../look/brief.ts";

export type StageLifecycle =
  | "blocked"
  | "eligible"
  | "in_progress"
  | "needs_studio_approval"
  | "approved"
  | "next_stage_eligible";

export interface CharacterStageRow {
  characterCode: string;
  characterName: string;
  design: { required: number; completed: number; approved: boolean; lifecycle: StageLifecycle };
  reference: { required: number; completed: number; approved: boolean; lifecycle: StageLifecycle };
  expressions: { required: number; completed: number; lifecycle: StageLifecycle };
  costume: { lifecycle: StageLifecycle };
}

export interface ProjectStageSnapshot {
  projectId: string;
  g1Locked: boolean;
  g1Eligible: boolean;
  expressionsEligible: boolean;
  characters: CharacterStageRow[];
  nextAction: string;
  blockers: string[];
}

const VIEWS = 4;

function designLifecycle(store: FileAssetStore, project: ProjectFixture, characterCode: string): CharacterStageRow["design"] {
  const designs = store.listAssets(project.projectId).filter((a) => a.deliverableType === "character_design" && a.entityCode === characterCode && a.lineage === "current");
  const approved = selectedDesign(store, project.projectId, characterCode, project);
  const g1Only = lookDevHumanGate(project) === "g1_only";
  const lifecycle: StageLifecycle = approved
    ? "approved"
    : designs.length === 0
      ? "blocked"
      : g1Only && designs.some((d) => qcQualifies(store, d))
        ? "in_progress"
        : designs.length >= 3
          ? "needs_studio_approval"
          : "in_progress";
  return { required: 3, completed: designs.length, approved: Boolean(approved), lifecycle };
}

function referenceLifecycle(store: FileAssetStore, project: ProjectFixture, characterCode: string): CharacterStageRow["reference"] {
  const design = selectedDesign(store, project.projectId, characterCode, project);
  if (!design) {
    return { required: VIEWS, completed: 0, approved: false, lifecycle: "blocked" };
  }
  const views = sheetViews(store, project.projectId, characterCode, design);
  const gateComplete = characterReferenceGateComplete(store, project, characterCode);
  const g1Only = lookDevHumanGate(project) === "g1_only";
  const lifecycle: StageLifecycle = gateComplete
    ? "approved"
    : views.length === VIEWS
      ? g1Only ? "in_progress" : "needs_studio_approval"
      : views.length > 0
        ? "in_progress"
        : selectedDesign(store, project.projectId, characterCode, project)
          ? "eligible"
          : "blocked";
  return { required: VIEWS, completed: views.length, approved: gateComplete, lifecycle };
}

export function summarizeProjectStages(store: FileAssetStore, project: ProjectFixture): ProjectStageSnapshot {
  const blockers: string[] = [];
  const characters = imagedCharacters(project).map((character) => {
    const design = designLifecycle(store, project, character.code);
    const reference = referenceLifecycle(store, project, character.code);
    const expressionDefs = requiredExpressions(project, character);
    const expressionAssets = store.listAssets(project.projectId).filter((a) => a.deliverableType === "expression_set" && a.entityCode === character.code && a.lineage === "current");
    const expressionPasses = expressionDefs.filter((def) => {
      const asset = expressionAssets.filter((a) => a.view === def.id).at(-1);
      return asset && qcQualifies(store, asset);
    }).length;
    const lib = referenceLibraryReady(store, project, character.code);
    const expressionsLifecycle: StageLifecycle = lib.ready
      ? expressionPasses === expressionDefs.length
        ? "approved"
        : "eligible"
      : "blocked";
    if (!lib.ready && isLastLetterProject(project.projectId)) blockers.push(`${character.code}: ${lib.reason}`);
    const costumeLifecycle: StageLifecycle = lib.ready ? "eligible" : "blocked";
    return {
      characterCode: character.code,
      characterName: character.name,
      design,
      reference,
      expressions: { required: expressionDefs.length, completed: expressionPasses, lifecycle: expressionsLifecycle },
      costume: { lifecycle: costumeLifecycle },
    };
  });

  const g1 = readG1(store, project.projectId);
  const g1Eligible = lookDevHumanGate(project) === "g1_only"
    ? readLookDevPackageSummary(store, project).complete
    : isLastLetterProject(project.projectId)
      ? imagedCharacters(project).every((c) => characterReferenceGateComplete(store, project, c.code))
      : characters.every((c) => c.reference.approved);
  const expressionsEligible = lookDevHumanGate(project) === "g1_only"
    ? characters.some((c) => c.expressions.lifecycle === "eligible" || c.expressions.lifecycle === "approved")
    : Boolean(g1) && characters.some((c) => c.expressions.lifecycle === "eligible" || c.expressions.lifecycle === "approved");

  let nextAction = "Generate character design options when none exist.";
  if (characters.some((c) => c.design.lifecycle === "needs_studio_approval")) {
    nextAction = "Studio: approve one QC-pass design per character to unlock reference views.";
  } else if (characters.some((c) => c.reference.lifecycle === "eligible" || c.reference.lifecycle === "in_progress")) {
    nextAction = "Reference views generate when a design is Studio-approved; complete missing views.";
  } else if (characters.some((c) => c.reference.lifecycle === "needs_studio_approval")) {
    nextAction = "Studio: approve each reference view after QC pass.";
  } else if (lookDevHumanGate(project) === "g1_only" && g1Eligible && !g1LocksDownstreamProduction(store, project, g1)) {
    nextAction = "Look-dev package QC-complete; record final G1 Look & Voice lock from Studio when ready.";
  } else if (g1Eligible && !g1 && lookDevHumanGate(project) !== "g1_only") {
    nextAction = "All character reference gates complete; G1 will record on the next Studio approval event.";
  } else if (g1LocksDownstreamProduction(store, project, g1) && expressionsEligible) {
    nextAction = "G1 locked. Use Generate expressions for a character when ready.";
  } else if (g1LocksDownstreamProduction(store, project, g1)) {
    nextAction = "G1 locked. Expression generation is eligible per character.";
  }

  return {
    projectId: project.projectId,
    g1Locked: g1LocksDownstreamProduction(store, project, g1),
    g1Eligible,
    expressionsEligible,
    characters,
    nextAction,
    blockers: [...new Set(blockers)],
  };
}

/** Designs awaiting human approval (QC technical minimum). */
export function designApproachable(store: FileAssetStore, asset: { lineage: string; deliverableType: string }): boolean {
  return asset.lineage === "current" && asset.deliverableType === "character_design";
}

export function referenceApproachable(store: FileAssetStore, project: ProjectFixture, asset: import("../schemas.ts").AssetRecord): boolean {
  if (asset.deliverableType !== "character_reference_sheet") return false;
  return technicalQualifies(store, asset) || qcQualifies(store, asset);
}