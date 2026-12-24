import { imagedCostumes, lightSceneFor } from "../look/cast.ts";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { writeDeliverableInventory } from "../look/registry.ts";
import {
  buildFirstKeyframePrompt,
  buildFramePatchPrompt,
  buildLastKeyframePrompt,
  buildLocationPrompt,
  buildMiddleKeyframePrompt,
  buildPropPrompt,
  buildSceneKeyPrompt,
  buildStoryboardPrompt,
  inputsHash,
} from "../prompts/recipes.ts";
import type { AssetRecord, BuiltPrompt, ProjectFixture } from "../schemas.ts";
import { keyframeInputSchema, locationDesignInputSchema, propReferenceInputSchema, sceneKeyInputSchema, storyboardInputSchema } from "../schemas.ts";
import { approvedLookViews, generateDeliverableWithRepair, type WorkflowDeps, type WorkflowResult } from "./run.ts";
import { lookDevAssetAccepted, lookDevHumanGate, qcQualifies, readG1 } from "./gates.ts";
import { currentDeliverableSlots } from "../handoff/current-deliverables.ts";
import { isCloseShot, setDressingFor } from "../prompts/storyboard-brief.ts";

type Reference = BuiltPrompt["references"][number];

function currentAssets(deps: WorkflowDeps, projectId: string, predicate: (asset: AssetRecord) => boolean): AssetRecord[] {
  return deps.store.listAssets(projectId).filter((asset) => asset.lineage === "current" && predicate(asset));
}

function ready(deps: WorkflowDeps, project: ProjectFixture, asset: AssetRecord | undefined): boolean {
  if (!asset || asset.lineage !== "current") return false;
  if (lookDevHumanGate(project) === "g1_only") {
    if (asset.workflowState === "needs_person") return false;
    if (!lookDevAssetAccepted(deps.store, project, asset) || !qcQualifies(deps.store, asset)) return false;
  } else if (asset.approval.state !== "approved") {
    return false;
  }
  if (asset.qcStatus === "fail" && asset.workflowState !== "needs_person") return false;
  const path = join(deps.store.projectDir(asset.projectId), "assets", asset.assetId, "qc.json");
  if (!existsSync(path)) return asset.qcStatus === "pass";
  const report = JSON.parse(readFileSync(path, "utf8")) as { answers?: Array<{ mustPass: boolean; answer: string }> };
  return !(report.answers ?? []).some((answer) => answer.mustPass && (answer.answer === "fail" || answer.answer === "not_visible"));
}

function blocked(message: string): WorkflowResult {
  return { status: "blocked", message, attempts: 0, assets: [], reports: [] };
}

async function oneImage(
  deps: WorkflowDeps,
  input: {
    project: ProjectFixture;
    prompt: BuiltPrompt;
    sent: Array<{ assetId: string; role: Reference["role"]; purpose: string; mimeType: string; bytes: Buffer }>;
    inputs: unknown;
    deliverableType: AssetRecord["deliverableType"];
    entityCode: string;
    view?: string;
    shotCode?: string;
    parentAssetId?: string;
    workflowName: string;
    workflowStep: string;
    targetKind: string;
    targetId: string;
    responseLost?: boolean;
  },
): Promise<{ asset?: AssetRecord; reused: boolean; stopped: boolean; capReached?: boolean }> {
  // The prompt text is an input: a changed brief makes the old picture stale (assignment C.4 step 4).
  const keyedInputs = { ...(input.inputs as Record<string, unknown>), promptSha: createHash("sha256").update(input.prompt.text).digest("hex").slice(0, 16) };
  const existing = deps.store.findGenerated(input.project.projectId, inputsHash(keyedInputs), input.prompt.recipeId);
  const sourcesCurrent = existing?.referenceAssetIds.every((id) => {
    try {
      return deps.store.getAsset(input.project.projectId, id).lineage === "current";
    } catch {
      return false;
    }
  }) ?? false;
  if (existing && sourcesCurrent) return { asset: { ...existing, reused: true }, reused: true, stopped: false };
  if (input.responseLost) return { reused: false, stopped: true };
  const saved = await generateDeliverableWithRepair(deps, {
    project: input.project,
    prompt: input.prompt,
    sent: input.sent,
    inputs: keyedInputs,
    persist: {
      project: input.project,
      projectId: input.project.projectId,
      deliverableType: input.deliverableType,
      entityCode: input.entityCode,
      parentAssetId: input.parentAssetId,
      view: input.view,
      shotCode: input.shotCode,
    },
    call: {
      workflowName: input.workflowName,
      workflowStep: input.workflowStep,
      targetKind: input.targetKind,
      targetId: input.targetId,
    },
  });
  // At the lifetime attempt cap nothing new is generated: the slot's newest picture stays its candidate and a
  // person decides at G1 (the run reports it).
  if (saved.capReached) {
    const latest = currentAssets(deps, input.project.projectId, (asset) => asset.deliverableType === input.deliverableType && asset.entityCode === input.entityCode && (asset.view ?? "") === (input.view ?? "")).at(-1);
    return { asset: latest, reused: true, stopped: false, capReached: true };
  }
  // The newest attempt is the current candidate for this entity.
  return { asset: saved.assets.at(-1), reused: false, stopped: false };
}

function finish(deps: WorkflowDeps, projectId: string, result: WorkflowResult): WorkflowResult {
  writeDeliverableInventory(deps.store, projectId);
  return result;
}

function fullLookDevContinueDespiteQc(project: ProjectFixture): boolean {
  return (process.env.EROS_FULL_LOOKDEV === "1" || process.env.EROS_PRJ_1147_FULL_LOOKDEV === "1") && Boolean(project.worldHandoffBinding);
}

export function costumeReady(deps: WorkflowDeps, project: ProjectFixture, characterCode?: string): string | undefined {
  const characterCodes = characterCode
    ? [characterCode]
    : [...new Set(imagedCostumes(project).map((costume) => costume.characterCode))];
  const continueDespiteQc = fullLookDevContinueDespiteQc(project);
  // Crowd looks and unseen characters get no costume picture (src/look/cast.ts), so they never gate props.
  const pictured = new Set(imagedCostumes(project).map((costume) => costume.code));
  for (const code of characterCodes) {
    const costumeCodes = project.costumes.filter((costume) => costume.characterCode === code && pictured.has(costume.code)).map((costume) => costume.code);
    if (!costumeCodes.length) continue;
    for (const costumeCode of costumeCodes) {
      const asset = currentAssets(deps, project.projectId, (item) => item.deliverableType === "costume_reference" && item.entityCode === costumeCode).at(-1);
      if (!asset) return `Costume ${costumeCode} has not been generated.`;
      if (continueDespiteQc) continue;
      if (asset.qcStatus === "fail" && asset.workflowState !== "needs_person") return `Costume ${costumeCode} QC is fail. Props stay blocked.`;
      if (!ready(deps, project, asset)) return `Costume ${costumeCode} still has a required QC item unresolved. Props stay blocked.`;
    }
  }
  return undefined;
}

export async function runPropReferences(raw: unknown, deps: WorkflowDeps): Promise<WorkflowResult> {
  const input = propReferenceInputSchema.parse(raw);
  if (!input.project.characters.length) return blocked("The project has no character.");
  const gate = costumeReady(deps, input.project);
  if (gate) return finish(deps, input.project.projectId, blocked(gate));
  const props = input.project.props.filter((prop) => !input.propCode || prop.code === input.propCode);
  if (input.propCode && !props.length) return finish(deps, input.project.projectId, blocked(`${input.propCode} is not a prop in the project fixture.`));
  const assets: AssetRecord[] = [];
  let stopped = false;
  for (const prop of props) {
    const prompt = buildPropPrompt(input.project, prop, deps.imageSize);
    const saved = await oneImage(deps, {
      project: input.project,
      prompt,
      sent: [],
      inputs: { recipe: prompt.recipeId, prop: prop.code },
      deliverableType: "prop_reference",
      entityCode: prop.code,
      workflowName: "props",
      workflowStep: "prop_reference",
      targetKind: "prop",
      targetId: prop.code,
      responseLost: input.responseLost,
    });
    if (saved.stopped) {
      stopped = true;
      break;
    }
    if (saved.asset) assets.push(saved.asset);
  }
  const unresolved = props.filter((prop) => {
    const asset = assets.find((item) => item.entityCode === prop.code);
    return !ready(deps, input.project, asset);
  }).map((prop) => prop.code);
  return finish(deps, input.project.projectId, {
    status: stopped ? "blocked" : unresolved.length ? "blocked" : "completed",
    message: stopped
      ? "The provider response was lost, so the remaining props were not requested again."
      : `Saved ${assets.length} prop reference(s): ${props.map((prop) => prop.code).join(", ") || "none"}. Unresolved QC: ${unresolved.join(", ") || "none"}. No prop outside the fixture was created.`,
    attempts: assets.filter((asset) => !asset.reused).length,
    assets,
    reports: [],
  });
}

export function propsReady(deps: WorkflowDeps, project: ProjectFixture): string | undefined {
  if (!project.props.length) return "No prop is recorded in the project fixture.";
  const continueDespiteQc = fullLookDevContinueDespiteQc(project);
  for (const prop of project.props) {
    const asset = currentAssets(deps, project.projectId, (item) => item.deliverableType === "prop_reference" && item.entityCode === prop.code).at(-1);
    if (!asset) return `Prop ${prop.code} has not been generated.`;
    if (continueDespiteQc) continue;
    if (!ready(deps, project, asset)) return `Prop ${prop.code} is not a current approved reference with its required checks resolved.`;
  }
  return undefined;
}

/**
 * The set dressing of a location as references: the accepted picture of every prop staged `set_dressing` with its
 * home in this location. Sent to the location design and to every scene key, so the set is drawn with the real
 * objects and the storyboard never receives two pictures that disagree.
 */
function setDressingSources(deps: WorkflowDeps, project: ProjectFixture, locationCode: string, firstIndex: number): {
  references: Reference[];
  sent: Array<{ assetId: string; role: Reference["role"]; purpose: string; mimeType: string; bytes: Buffer }>;
} {
  const slots = currentDeliverableSlots(project, deps.store.listAssets(project.projectId), deps.store.projectDir(project.projectId));
  const references: Reference[] = [];
  const sent: Array<{ assetId: string; role: Reference["role"]; purpose: string; mimeType: string; bytes: Buffer }> = [];
  for (const { prop, place } of setDressingFor(project, locationCode)) {
    const asset = slots.find((slot) => slot.kind === "prop" && slot.entityCode === prop.code)?.accepted;
    if (!asset) continue;
    const purpose = `the accepted prop ${prop.name} (${prop.code}): exactly how this object looks. It belongs here: ${place}.`;
    references.push({ index: firstIndex + references.length, assetId: asset.assetId, role: "prop", purpose });
    sent.push({ assetId: asset.assetId, role: "prop", purpose, mimeType: asset.mimeType, bytes: deps.store.readBytes(asset) });
  }
  return { references, sent };
}

export async function runLocationDesigns(raw: unknown, deps: WorkflowDeps): Promise<WorkflowResult> {
  const input = locationDesignInputSchema.parse(raw);
  const gate = propsReady(deps, input.project);
  if (gate) return finish(deps, input.project.projectId, blocked(gate));
  const locations = input.project.locations.filter((location) => !input.locationCode || location.code === input.locationCode);
  if (input.locationCode && !locations.length) return finish(deps, input.project.projectId, blocked(`${input.locationCode} is not a location in the project fixture.`));
  const missing = locations.filter((location) => location.layout.length === 0 || location.architecture.length === 0);
  if (missing.length) return finish(deps, input.project.projectId, blocked(`Location facts are incomplete for ${missing.map((location) => location.code).join(", ")}. No image was requested.`));
  const assets: AssetRecord[] = [];
  let stopped = false;
  for (const location of locations) {
    const dressing = setDressingSources(deps, input.project, location.code, 1);
    const prompt = buildLocationPrompt(input.project, location, deps.imageSize, dressing.references);
    const saved = await oneImage(deps, {
      project: input.project,
      prompt,
      sent: dressing.sent,
      inputs: { recipe: prompt.recipeId, location: location.code, layout: location.layout },
      deliverableType: "location_design",
      entityCode: location.code,
      workflowName: "locations",
      workflowStep: "location_design",
      targetKind: "location",
      targetId: location.code,
      responseLost: input.responseLost,
    });
    if (saved.stopped) {
      stopped = true;
      break;
    }
    if (saved.asset) assets.push(saved.asset);
  }
  const pending = locations.filter((location) => !ready(deps, input.project, assets.find((asset) => asset.entityCode === location.code)));
  return finish(deps, input.project.projectId, {
    status: stopped || pending.length ? "blocked" : "completed",
    message: stopped ? "The provider response was lost, so the remaining locations were not requested again." : `Saved ${assets.length} location design(s). ${pending.length ? "A scene key waits for QC pass and a person's approval of the layout." : "Location designs are approved."}`,
    attempts: assets.filter((asset) => !asset.reused).length,
    assets,
    reports: [],
  });
}

export async function runSceneKeys(raw: unknown, deps: WorkflowDeps): Promise<WorkflowResult> {
  const input = sceneKeyInputSchema.parse(raw);
  const scenes = input.project.scenes.filter((scene) => !input.sceneCode || scene.code === input.sceneCode);
  if (input.sceneCode && !scenes.length) return finish(deps, input.project.projectId, blocked(`${input.sceneCode} is not a scene in the project fixture.`));
  const assets: AssetRecord[] = [];
  let stopped = false;
  const notes: string[] = [];
  for (const scene of scenes) {
    if (!scene.timeOfDay || !scene.lightDirection || !scene.colourTemperature || scene.practicalLights.length === 0) {
      notes.push(`${scene.code} is missing lighting facts.`);
      continue;
    }
    const location = input.project.locations.find((item) => item.code === scene.locationCode);
    if (!location) {
      notes.push(`${scene.code} names unknown location ${scene.locationCode}.`);
      continue;
    }
    const designs = currentAssets(deps, input.project.projectId, (asset) => asset.deliverableType === "location_design" && asset.entityCode === location.code);
    // Prefer the newest QC-passed design; fall back to the newest attempt only when none passed.
    const design = designs.filter((asset) => asset.qcStatus === "pass").at(-1) ?? designs.at(-1);
    const locationOk = design && (fullLookDevContinueDespiteQc(input.project) || ready(deps, input.project, design));
    if (!locationOk) {
      notes.push(`${scene.code} needs the approved QC-passed location design for ${location.code}.`);
      continue;
    }
    const purpose = scene.setting === "interior" && location.intExt === "INT/EXT"
      ? `the approved design of ${location.name}. Use its architecture, materials and period for the room inside it.`
      : `the approved layout of ${location.name}. Keep the room. Change only the light.`;
    const dressing = setDressingSources(deps, input.project, location.code, 2);
    const references: Reference[] = [{ index: 1, assetId: design.assetId, role: "location", purpose }, ...dressing.references];
    const prompt = buildSceneKeyPrompt(input.project, location, scene, deps.imageSize, references);
    const saved = await oneImage(deps, {
      project: input.project,
      prompt,
      sent: [{ assetId: design.assetId, role: "location", purpose, mimeType: design.mimeType, bytes: deps.store.readBytes(design) }, ...dressing.sent],
      inputs: { recipe: prompt.recipeId, scene: scene.code, location: design.assetId },
      deliverableType: "scene_key",
      entityCode: scene.code,
      parentAssetId: design.assetId,
      workflowName: "locations",
      workflowStep: "scene_key",
      targetKind: "scene",
      targetId: scene.code,
      responseLost: input.responseLost,
    });
    if (saved.stopped) {
      stopped = true;
      break;
    }
    if (saved.asset) assets.push(saved.asset);
  }
  const pending = scenes.filter((scene) => {
    const asset = assets.find((item) => item.entityCode === scene.code);
    return asset ? !ready(deps, input.project, asset) : false;
  });
  return finish(deps, input.project.projectId, {
    status: stopped || notes.length || pending.length ? "blocked" : "completed",
    message: [stopped ? "The provider response was lost, so the remaining scene keys were not requested again." : `Saved ${assets.length} scene key(s).`, pending.length ? "Storyboard waits for QC pass and approval." : "", ...notes].filter(Boolean).join(" "),
    attempts: assets.filter((asset) => !asset.reused).length,
    assets,
    reports: [],
  });
}

export function shotSources(deps: WorkflowDeps, project: ProjectFixture, shot: ProjectFixture["shots"][number]): { references: Reference[]; sent: Array<{ assetId: string; role: Reference["role"]; purpose: string; mimeType: string; bytes: Buffer }>; error?: string } {
  const references: Reference[] = [];
  const sent: Array<{ assetId: string; role: Reference["role"]; purpose: string; mimeType: string; bytes: Buffer }> = [];
  const push = (asset: AssetRecord, role: Reference["role"], purpose: string) => {
    references.push({ index: references.length + 1, assetId: asset.assetId, role, purpose });
    sent.push({ assetId: asset.assetId, role, purpose, mimeType: asset.mimeType, bytes: deps.store.readBytes(asset) });
  };
  if (lookDevHumanGate(project) === "g1_only") return shotSourcesFromAcceptedSlots(deps, project, shot, push, references, sent);
  for (const code of shot.characterCodes) {
    let views: AssetRecord[];
    try {
      views = approvedLookViews(deps.store, project.projectId, code, project);
    } catch (error) {
      return { references, sent, error: error instanceof Error ? error.message : String(error) };
    }
    const unready = views.filter((view) => !ready(deps, project, view));
    if (unready.length) return { references, sent, error: `${code} reference views still have an unresolved required QC item: ${unready.map((view) => view.view).join(", ")}.` };
    for (const view of views) push(view, "character_identity", `the approved ${view.view} view of ${code}.`);
  }
  for (const code of shot.costumeCodes) {
    const costume = currentAssets(deps, project.projectId, (asset) => asset.deliverableType === "costume_reference" && asset.entityCode === code).at(-1);
    if (!costume || !ready(deps, project, costume)) return { references, sent, error: `Shot ${shot.code} needs the approved costume ${code} with its required checks resolved.` };
    push(costume, "approved_costume", `the approved ${code} costume.`);
  }
  for (const code of shot.propCodes) {
    const prop = currentAssets(deps, project.projectId, (asset) => asset.deliverableType === "prop_reference" && asset.entityCode === code).at(-1);
    if (!prop || !ready(deps, project, prop)) return { references, sent, error: `Shot ${shot.code} needs the approved prop ${code} with its required checks resolved.` };
    push(prop, "prop", `the approved ${code} prop.`);
  }
  const lightCode = lightSceneFor(project, shot)?.code ?? shot.sceneCode;
  const scene = currentAssets(deps, project.projectId, (asset) => asset.deliverableType === "scene_key" && asset.entityCode === lightCode).at(-1);
  if (!scene || !ready(deps, project, scene)) return { references, sent, error: `Shot ${shot.code} needs the approved scene key ${lightCode} with its required checks resolved.` };
  push(scene, "scene_key", `the approved scene key ${lightCode}.`);
  return { references, sent };
}

/** Views to send per character so a shot stays inside the provider's character-reference limit (Nano Banana: 4). */
export const STORYBOARD_CHARACTER_REFERENCE_LIMIT = 4;
/** All pictures sent with one shot frame. ViMax caps its reference selection at 8; past that the model loses the place. */
export const MAX_SHOT_REFERENCES = 8;
const VIEW_PREFERENCE = ["front", "three_quarter", "profile", "back"];

/**
 * g1_only projects: a reference is the slot's current accepted picture (newest QC pass, ignoring discarded and
 * superseded attempts), the same rule the hand-off to Charith uses, so a storyboard frame is always built from
 * exactly the pictures Charith receives.
 */
function shotSourcesFromAcceptedSlots(
  deps: WorkflowDeps,
  project: ProjectFixture,
  shot: ProjectFixture["shots"][number],
  push: (asset: AssetRecord, role: Reference["role"], purpose: string) => void,
  references: Reference[],
  sent: Array<{ assetId: string; role: Reference["role"]; purpose: string; mimeType: string; bytes: Buffer }>,
): { references: Reference[]; sent: typeof sent; error?: string } {
  const slots = currentDeliverableSlots(project, deps.store.listAssets(project.projectId), deps.store.projectDir(project.projectId));
  const accepted = (kind: string, entityCode: string, view?: string) =>
    slots.find((slot) => slot.kind === kind && slot.entityCode === entityCode && (view === undefined || slot.view === view))?.accepted;
  // A close shot needs only the face: one view per person, so the references do not pull the frame wide.
  const close = isCloseShot(shot.shotSize);
  // Every needed picture is found first, then ordered: missing pictures block before anything is sent.
  const lightCode = lightSceneFor(project, shot)?.code ?? shot.sceneCode;
  const scene = accepted("scene_key", lightCode);
  if (!scene) return { references, sent, error: `Shot ${shot.code} needs the accepted scene key ${lightCode}.` };
  const viewsByPerson = new Map<string, AssetRecord[]>();
  for (const code of shot.characterCodes) {
    const views = VIEW_PREFERENCE.map((view) => accepted("reference_view", code, view)).filter((asset): asset is AssetRecord => Boolean(asset));
    if (!views.length) return { references, sent, error: `Shot ${shot.code} needs an accepted reference view of ${code}.` };
    viewsByPerson.set(code, views);
  }
  const missingLook = shot.costumeCodes.find((look) => !accepted("costume", look));
  if (missingLook) return { references, sent, error: `Shot ${shot.code} needs the accepted look ${missingLook}.` };
  const missingProp = shot.propCodes.find((code) => !accepted("prop", code));
  if (missingProp) return { references, sent, error: `Shot ${shot.code} needs the accepted prop ${missingProp}.` };
  const scenePurpose = close
    ? `the accepted scene key ${lightCode}, a wide view of the place: use it ONLY for the light, colour and materials. This shot is far tighter; do not copy its framing.`
    : /\bwide\b/i.test(shot.shotSize) && !/medium/i.test(shot.shotSize)
      ? `the accepted scene key ${lightCode}: THE SET. This is the exact place of the shot; keep its walls (material and colour), floor, windows, doors and fixed objects where they are, and add the people and props to it. Its light is the scene's light.`
      // A medium or medium-wide shot is tighter than the key: the key sets the room, never the framing
      // (SH002_01 and SH001_01 copied the key's wide framing when it was "the exact place").
      : `the accepted scene key ${lightCode}: THE SET, seen wide. The shot is in this exact place (same walls, material and colour, floor, windows, doors, fixed objects on the same sides) and has its light, but the camera is closer: frame it as the shot card says, never as wide as this picture.`;
  // ViMax pattern: the place picture is the main reference, first, so the room is never redrawn from text
  // (SH001_01 got dark wooden walls when the scene key was image 11 of 11). On a close shot it stays last.
  if (!close) push(scene, "scene_key", scenePurpose);
  // One face view per person first; a second (never more: a turnaround strip pulls the frame towards a character
  // sheet) only while the shot stays within the reference budget.
  const extraViews = close ? 0 : Math.max(0, MAX_SHOT_REFERENCES - (close ? 0 : 1) - shot.characterCodes.length - shot.costumeCodes.length - shot.propCodes.length - (shot.storyboardReason === "match_cut" ? 1 : 0));
  const perCharacter = close ? 1 : Math.min(2, Math.max(1, Math.floor(STORYBOARD_CHARACTER_REFERENCE_LIMIT / Math.max(1, shot.characterCodes.length))), 1 + Math.floor(extraViews / Math.max(1, shot.characterCodes.length)));
  for (const code of shot.characterCodes) {
    const name = project.characters.find((character) => character.code === code)?.name ?? code;
    for (const view of viewsByPerson.get(code)!.slice(0, perCharacter)) push(view, "character_identity", `the accepted ${view.view} reference view of ${name} (${code}): who this person is. Do not copy the pose or background.`);
  }
  shot.costumeCodes.forEach((look, index) => {
    const name = project.characters.find((character) => character.code === shot.characterCodes[index])?.name ?? look;
    push(accepted("costume", look)!, "approved_costume", `the accepted look ${look}: what ${name} wears in this shot.`);
  });
  for (const code of shot.propCodes) {
    push(accepted("prop", code)!, "prop", `the accepted prop ${project.props.find((prop) => prop.code === code)?.name ?? code} (${code}): how this object looks${project.props.find((prop) => prop.code === code)?.staging === "set_piece" ? " (full size, in its place)" : ""}. Not where it is: its place in this shot is written below.`);
  }
  if (close) push(scene, "scene_key", scenePurpose);
  if (shot.storyboardReason === "match_cut" && shot.matchCutWith) {
    // The accepted frame of the matched shot (superseded frames from an older card never count).
    const matched = accepted("storyboard_frame", shot.matchCutWith);
    if (matched) push(matched, "storyboard", `the storyboard frame of ${shot.matchCutWith}: match its camera height and frame geometry only.`);
  }
  return { references, sent };
}

export async function runStoryboardFrames(raw: unknown, deps: WorkflowDeps): Promise<WorkflowResult> {
  const input = storyboardInputSchema.parse(raw);
  const shots = input.project.shots.filter((shot) => shot.needsImage && (!input.shotCode || shot.code === input.shotCode));
  if (input.shotCode && !input.project.shots.some((shot) => shot.code === input.shotCode)) {
    return finish(deps, input.project.projectId, blocked(`${input.shotCode} is not in the storyboard.`));
  }
  const assets: AssetRecord[] = [];
  const notes: string[] = [];
  let stopped = false;
  for (const shot of shots) {
    const sources = shotSources(deps, input.project, shot);
    if (sources.error) {
      notes.push(sources.error);
      continue;
    }
    const prompt = buildStoryboardPrompt(input.project, shot, deps.imageSize, sources.references);
    const saved = await oneImage(deps, {
      project: input.project,
      prompt,
      sent: sources.sent,
      inputs: { recipe: prompt.recipeId, shot: shot.code, sources: sources.references.map((item) => item.assetId) },
      deliverableType: "storyboard_frame",
      entityCode: shot.code,
      view: shot.code,
      shotCode: shot.code,
      parentAssetId: sources.references.at(-1)?.assetId,
      workflowName: "storyboard",
      workflowStep: "storyboard_frame",
      targetKind: "shot",
      targetId: shot.code,
      responseLost: input.responseLost,
    });
    if (saved.stopped) {
      stopped = true;
      break;
    }
    if (saved.capReached) notes.push(`${shot.code}: attempt cap reached; nothing new generated, a person decides at G1.`);
    if (saved.asset) assets.push(saved.asset);
  }
  const pending = shots.filter((shot) => {
    const asset = assets.find((item) => item.entityCode === shot.code);
    return asset ? !ready(deps, input.project, asset) : false;
  });
  return finish(deps, input.project.projectId, {
    status: stopped || notes.length || pending.length || assets.length !== shots.length ? "blocked" : "completed",
    message: [`Saved ${assets.length} storyboard frame(s) for shots marked needsImage.`, readG1(deps.store, input.project.projectId) ? "" : "G1 is not locked: these are pre-G1 trial frames (Harsha doc step 7 follows G1).", pending.length ? "Keyframes wait for QC pass and approval." : "", stopped ? "A lost response stopped the remaining panels." : "", ...notes].filter(Boolean).join(" "),
    attempts: assets.filter((asset) => !asset.reused).length,
    assets,
    reports: [],
  });
}

export async function runKeyframeFrames(raw: unknown, deps: WorkflowDeps): Promise<WorkflowResult> {
  const input = keyframeInputSchema.parse(raw);
  const frames = input.project.keyframes.filter((frame) => !input.shotCode || frame.shotCode === input.shotCode);
  const assets: AssetRecord[] = [];
  const notes: string[] = [];
  let stopped = false;
  for (const frame of frames) {
    const shot = input.project.shots.find((item) => item.code === frame.shotCode);
    if (!shot) {
      notes.push(`${frame.shotCode} is not a storyboard shot.`);
      continue;
    }
    // The storyboard frame is optional (WP4 draws one only for marked shots); when accepted it sets composition.
    const boardCandidate = currentAssets(deps, input.project.projectId, (asset) => asset.deliverableType === "storyboard_frame" && asset.entityCode === shot.code && asset.qcStatus === "pass").at(-1);
    const board = boardCandidate && ready(deps, input.project, boardCandidate) ? boardCandidate : undefined;
    const lightCode = lightSceneFor(input.project, shot)?.code ?? shot.sceneCode;
    const scene = currentAssets(deps, input.project.projectId, (asset) => asset.deliverableType === "scene_key" && asset.entityCode === lightCode).at(-1);
    if (!scene || !ready(deps, input.project, scene)) {
      notes.push(`${frame.shotCode} ${frame.position} needs the approved scene key.`);
      continue;
    }
    const boardPurpose = `the approved storyboard frame for ${shot.code}.`;
    const scenePurpose = `the approved scene key ${shot.sceneCode}.`;
    let prompt: BuiltPrompt;
    let sent: Array<{ assetId: string; role: Reference["role"]; purpose: string; mimeType: string; bytes: Buffer }>;
    let deliverableType: AssetRecord["deliverableType"];
    if (frame.position === "frame_patch") {
      if (!frame.takeFrameAssetId || !frame.patchInstruction) {
        notes.push(`${frame.shotCode} frame patch has no take frame or patch instruction.`);
        continue;
      }
      let take: AssetRecord;
      try {
        take = deps.store.getAsset(input.project.projectId, frame.takeFrameAssetId);
      } catch {
        notes.push(`${frame.shotCode} take frame ${frame.takeFrameAssetId} is not stored.`);
        continue;
      }
      if (take.lineage !== "current" || take.approval.state !== "approved") {
        notes.push(`${frame.shotCode} take frame is not a current approved source.`);
        continue;
      }
      const purpose = "the approved take frame to patch.";
      const references: Reference[] = [{ index: 1, assetId: take.assetId, role: "take_frame", purpose }];
      sent = [{ assetId: take.assetId, role: "take_frame", purpose, mimeType: take.mimeType, bytes: deps.store.readBytes(take) }];
      if (board) {
        references.push({ index: 2, assetId: board.assetId, role: "storyboard", purpose: boardPurpose });
        sent.push({ assetId: board.assetId, role: "storyboard", purpose: boardPurpose, mimeType: board.mimeType, bytes: deps.store.readBytes(board) });
      }
      prompt = buildFramePatchPrompt(input.project, frame.patchInstruction, deps.imageSize, references);
      deliverableType = "frame_patch";
    } else {
      // WP4: the look's sheet views, looks, props and scene key (same picker as storyboard frames), plus the
      // accepted storyboard frame when the shot has one.
      const sources = shotSources(deps, input.project, shot);
      if (sources.error) {
        notes.push(`${frame.shotCode} ${frame.position}: ${sources.error}`);
        continue;
      }
      const references: Reference[] = [...sources.references];
      sent = [...sources.sent];
      if (board && !references.some((ref) => ref.assetId === board.assetId)) {
        references.push({ index: references.length + 1, assetId: board.assetId, role: "storyboard", purpose: `${boardPurpose} It sets the composition.` });
        sent.push({ assetId: board.assetId, role: "storyboard", purpose: `${boardPurpose} It sets the composition.`, mimeType: board.mimeType, bytes: deps.store.readBytes(board) });
      }
      void scenePurpose;
      const builder = frame.position === "first" ? buildFirstKeyframePrompt : frame.position === "middle" ? buildMiddleKeyframePrompt : buildLastKeyframePrompt;
      prompt = builder(input.project, frame.requirement, deps.imageSize, references, shot);
      deliverableType = frame.position === "first" ? "keyframe_first" : frame.position === "middle" ? "keyframe_middle" : "keyframe_last";
    }
    const saved = await oneImage(deps, {
      project: input.project,
      prompt,
      sent,
      inputs: { recipe: prompt.recipeId, shot: frame.shotCode, position: frame.position, sources: sent.map((item) => item.assetId) },
      deliverableType,
      entityCode: frame.shotCode,
      view: frame.position,
      shotCode: frame.shotCode,
      parentAssetId: board?.assetId ?? scene.assetId,
      workflowName: "keyframes",
      workflowStep: deliverableType,
      targetKind: "shot",
      targetId: frame.shotCode,
      responseLost: input.responseLost,
    });
    if (saved.stopped) {
      stopped = true;
      break;
    }
    if (saved.asset) assets.push(saved.asset);
  }
  return finish(deps, input.project.projectId, {
    status: stopped || notes.length || assets.length !== frames.length ? "blocked" : "completed",
    message: [`Saved ${assets.length} keyframe(s) from ${frames.length} requested strategy row(s). Middle and ending frames are generated only when the fixture lists them.`, stopped ? "A lost response stopped the remaining frames." : "", ...notes].filter(Boolean).join(" "),
    attempts: assets.filter((asset) => !asset.reused).length,
    assets,
    reports: [],
  });
}
