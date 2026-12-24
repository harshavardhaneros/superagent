import { imagedCharacters } from "../look/cast.ts";
import { STILL_IMAGE_REPAIR_POLICY } from "../qc/repair-policy.ts";
import { requiredExpressions } from "../look/brief.ts";
import { recordReviewDecision } from "../review/decisions.ts";
import type { ProjectFixture } from "../schemas.ts";
import type { WorkflowDeps } from "./run.ts";
import { costumeReady, runKeyframeFrames, runLocationDesigns, runPropReferences, runSceneKeys, runStoryboardFrames } from "./deliverables.ts";
import { characterReferenceGateComplete, isLastLetterProject, lookDevAssetAccepted, lookDevHumanGate, readG1, referenceViewsForProject, selectedDesign, sheetViews } from "./gates.ts";
import { runCostumeReference, runExpressions, runReferenceSheet } from "./run.ts";

export interface AdvanceResult {
  stage:
    | "waiting_for_design_selection"
    | "reference_views"
    | "waiting_for_reference_approval"
    | "waiting_for_project_g1"
    | "expressions_eligible"
    | "expressions"
    | "paused_for_expression_review"
    | "costume"
    | "costume_started"
    | "props"
    | "locations"
    | "scene_keys"
    | "storyboard"
    | "keyframes";
  message: string;
  generated: string[];
  providerCallsSkipped: boolean;
}

/** The newest current asset for each required expression must have a current QC pass. Approval stays separate. */
export function expressionGate(deps: WorkflowDeps, project: ProjectFixture, characterCode: string): string[] {
  const character = project.characters.find((item) => item.code === characterCode);
  if (!character) return ["unknown"];
  const assets = deps.store.listAssets(project.projectId).filter((asset) => asset.deliverableType === "expression_set" && asset.entityCode === characterCode && asset.lineage === "current");
  const unresolved: string[] = [];
  for (const expression of requiredExpressions(project, character)) {
    const newest = assets.filter((asset) => asset.view === expression.id).sort((left, right) => left.createdAt.localeCompare(right.createdAt)).at(-1);
    if (!newest || newest.qcStatus !== "pass") unresolved.push(expression.id);
  }
  return unresolved;
}

function characterCodeFor(project: ProjectFixture, code: string): string {
  if (project.characters.some((character) => character.code === code)) return code;
  return project.costumes.find((costume) => costume.code === code)?.characterCode
    ?? project.shots.find((shot) => shot.code === code || shot.sceneCode === code || shot.propCodes.includes(code) || shot.locationCode === code)?.characterCodes[0]
    ?? code;
}

/**
 * Continues the stills pipeline from the latest human approval.
 * It never approves an asset and never treats a QC pass as approval.
 */
export async function advancePipeline(deps: WorkflowDeps, project: ProjectFixture, characterCode: string, options?: { responseLost?: boolean; costumeCode?: string; continuePastExpressions?: boolean; authorizeRepair?: boolean; autoStartExpressions?: boolean }): Promise<AdvanceResult> {
  characterCode = characterCodeFor(project, characterCode);
  const design = selectedDesign(deps.store, project.projectId, characterCode, project);
  if (!design) {
    return { stage: "waiting_for_design_selection", message: "No QC-passed design is available for this character. Under g1_only, the newest QC-pass design is used automatically.", generated: [], providerCallsSkipped: true };
  }
  const requiredViews = referenceViewsForProject(project);
  const viewFor = (view: string) => sheetViews(deps.store, project.projectId, characterCode, design, project).find((asset) => asset.view === view) ?? deps.store.listAssets(project.projectId).find((asset) => asset.deliverableType === "character_reference_sheet" && asset.entityCode === characterCode && asset.view === view && asset.lineage === "current" && (asset.parentAssetId === design.assetId || asset.referenceAssetIds.includes(design.assetId)));
  const missingViews = requiredViews.filter((view) => !viewFor(view));
  if (missingViews.length > 0) {
    if (options?.responseLost) {
      return { stage: "reference_views", message: "A provider response was lost, so missing reference views were not requested again.", generated: [], providerCallsSkipped: true };
    }
    const sheet = await runReferenceSheet({
      project,
      characterCode,
      identityAssetId: design.assetId,
      views: missingViews,
      maxAttempts: STILL_IMAGE_REPAIR_POLICY.maxAttempts,
      authorizeRepair: options?.authorizeRepair === true,
    }, deps);
    return {
      stage: "reference_views",
      message: sheet.message,
      generated: sheet.assets.filter((asset) => !asset.reused).map((asset) => asset.assetId),
      providerCallsSkipped: false,
    };
  }
  const currentViews = requiredViews.map((view) => viewFor(view));
  if (lookDevHumanGate(project) === "per_asset" && currentViews.some((asset) => !asset || asset.approval.state !== "approved")) {
    return { stage: "waiting_for_reference_approval", message: "Reference views are saved. A person has not approved every view, so expressions were not started.", generated: [], providerCallsSkipped: true };
  }
  if (lookDevHumanGate(project) === "g1_only" && currentViews.some((asset) => !asset || !lookDevAssetAccepted(deps.store, project, asset))) {
    return { stage: "waiting_for_reference_approval", message: "Reference views are saved but not all pass QC gates yet.", generated: [], providerCallsSkipped: true };
  }
  if (isLastLetterProject(project.projectId) && lookDevHumanGate(project) !== "g1_only") {
    if (!readG1(deps.store, project.projectId)) {
      return {
        stage: "waiting_for_project_g1",
        message: "This character's four reference views are approved. Project G1 stays open until every character completes reference gates.",
        generated: [],
        providerCallsSkipped: true,
      };
    }
    if (options?.autoStartExpressions !== true) {
      return {
        stage: "expressions_eligible",
        message: "G1 is locked. Expression generation is eligible for this character; start it from the Studio stage action when ready.",
        generated: [],
        providerCallsSkipped: true,
      };
    }
  }
  if (lookDevHumanGate(project) === "g1_only" && isLastLetterProject(project.projectId)) {
    const pending = imagedCharacters(project).filter((character) => !characterReferenceGateComplete(deps.store, project, character.code));
    if (pending.length > 0) {
      return {
        stage: "waiting_for_reference_approval",
        message: `Reference gates incomplete for: ${pending.map((c) => c.code).join(", ")}. Expressions were not started.`,
        generated: [],
        providerCallsSkipped: true,
      };
    }
    if (options?.autoStartExpressions !== true) {
      return {
        stage: "expressions_eligible",
        message: "Reference gates are complete. Expression generation is eligible; start it from the Studio stage action when ready. Final G1 locks after the full look-dev package.",
        generated: [],
        providerCallsSkipped: true,
      };
    }
  }
  const expressions = options?.responseLost
    ? await runExpressions({ project, characterCode, responseLost: true }, deps)
    : await runExpressions({ project, characterCode, authorizeRepair: options?.authorizeRepair }, deps);
  const unresolved = expressionGate(deps, project, characterCode);
  if (unresolved.length > 0) {
    return {
      stage: "paused_for_expression_review",
      message: `Expressions are not a completed stage. Unresolved: ${unresolved.join(", ")}. A QC pass does not approve them. Costume was not started. ${expressions.message}`,
      generated: expressions.assets.filter((asset) => !asset.reused).map((asset) => asset.assetId),
      providerCallsSkipped: options?.responseLost === true,
    };
  }
  if (options?.continuePastExpressions !== true) {
    return {
      stage: "expressions",
      message: `The required expression checks are recorded. G1 Look & Voice lock is not written here. Costume and later pictures were not started. ${expressions.message}`,
      generated: expressions.assets.filter((asset) => !asset.reused).map((asset) => asset.assetId),
      providerCallsSkipped: options?.responseLost === true,
    };
  }
  const costumeCode = options?.costumeCode ?? project.costumes.find((costume) => costume.characterCode === characterCode)?.code;
  if (!costumeCode) {
    return { stage: "costume", message: `No costume is recorded for ${characterCode}.`, generated: [], providerCallsSkipped: true };
  }
  const costume = await runCostumeReference({ project, characterCode, costumeCode, responseLost: options?.responseLost }, deps);
  const generated = costume.assets.filter((asset) => !asset.reused).map((asset) => asset.assetId);
  const costumeGate = costumeReady(deps, project, characterCode);
  if (costumeGate) {
    return { stage: costume.assets.length ? "costume_started" : "costume", message: `${costume.message} ${costumeGate}`, generated, providerCallsSkipped: options?.responseLost === true && generated.length === 0 };
  }
  const props = await runPropReferences({ project, responseLost: options?.responseLost }, deps);
  generated.push(...props.assets.filter((asset) => !asset.reused).map((asset) => asset.assetId));
  if (props.status !== "completed") {
    return { stage: "props", message: props.message, generated, providerCallsSkipped: options?.responseLost === true };
  }
  const locations = await runLocationDesigns({ project, responseLost: options?.responseLost }, deps);
  generated.push(...locations.assets.filter((asset) => !asset.reused).map((asset) => asset.assetId));
  if (locations.status !== "completed") {
    return { stage: "locations", message: locations.message, generated, providerCallsSkipped: options?.responseLost === true };
  }
  const scenes = await runSceneKeys({ project, responseLost: options?.responseLost }, deps);
  generated.push(...scenes.assets.filter((asset) => !asset.reused).map((asset) => asset.assetId));
  if (scenes.status !== "completed") {
    return { stage: "scene_keys", message: scenes.message, generated, providerCallsSkipped: options?.responseLost === true };
  }
  const boards = await runStoryboardFrames({ project, responseLost: options?.responseLost }, deps);
  generated.push(...boards.assets.filter((asset) => !asset.reused).map((asset) => asset.assetId));
  if (boards.status !== "completed") {
    return { stage: "storyboard", message: boards.message, generated, providerCallsSkipped: options?.responseLost === true };
  }
  const frames = await runKeyframeFrames({ project, responseLost: options?.responseLost }, deps);
  generated.push(...frames.assets.filter((asset) => !asset.reused).map((asset) => asset.assetId));
  return { stage: "keyframes", message: frames.message, generated, providerCallsSkipped: options?.responseLost === true && frames.attempts === 0 };
}

export async function selectDesignAndAdvance(deps: WorkflowDeps, project: ProjectFixture, assetId: string, reviewer: string): Promise<{ approvalState: string; advance: AdvanceResult }> {
  const decision = recordReviewDecision(deps.store, { projectId: project.projectId, assetId, decision: "approve", reviewer });
  const advance = await advancePipeline(deps, project, decision.asset.entityCode);
  return { approvalState: decision.asset.approval.state, advance };
}
