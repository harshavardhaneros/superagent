/**
 * Storyboard frame checklist (storyboard_v1).
 *
 * A storyboard frame is judged against the shot card (size, angle, composition, screen sides, action) and
 * against every approved picture it was built from: each person's identity and look, the props, and the
 * scene key's light. Expected values come from the world bible and the shot list (prompts/storyboard-brief.ts),
 * never from the generation prompt.
 */
import { storyboardBrief } from "../prompts/storyboard-brief.ts";
import type { ProjectFixture } from "../schemas.ts";
import type { ApprovedReference, IndependentChecklistItem } from "./checklist-v2.ts";

export const STORYBOARD_QC_CHECKLIST_VERSION = "storyboard_v1";

function row(
  item: string,
  description: string,
  expected: string,
  source: string,
  mustPass: boolean,
  kind: IndependentChecklistItem["kind"],
  referenceAssetIds: string[] = [],
  checkable = true,
  unavailableReason?: string,
): IndependentChecklistItem {
  return { item, description, expected, source, mustPass, checkable, kind, referenceAssetIds, unavailableReason };
}

/**
 * Permanent marks are asked for in every shot "whenever that part is in frame". In a wide or dim shot they are
 * often too small to see; that must not block the frame. Only a mark clearly on the wrong side, or missing
 * where that part is large and clear, fails.
 */
function forQc(text: string): string {
  return text.replaceAll("(visible whenever that part is in frame)", "(a permanent mark: check it only where that part is large and clear enough to see; too small, dim, covered or turned away is fine and is a pass for this mark; it fails only if clearly on the wrong side or clearly missing)");
}

/**
 * Judge only what the framing shows. A knees-up shot hides bare feet and a wide shot shrinks a whistle to a few
 * pixels (SH002_01 failed twice on exactly that): a part outside the frame, hidden or too small is a pass for that
 * part, never not_visible. It fails only when it is clearly wrong, or clearly missing where it is large and visible.
 */
const FRAMING_RULE = "Judge only what this framing shows: a garment part, accessory, footwear or mark that is outside the frame, hidden by the pose or an object, or too small to make out at this shot size is a PASS for that part (answer pass and say so), never not_visible. It fails only if it is clearly wrong, or clearly missing where it should be large and plainly visible.";

export function buildStoryboardSemanticItems(input: {
  project: ProjectFixture;
  shot: ProjectFixture["shots"][number] | undefined;
  references: ApprovedReference[];
}): IndependentChecklistItem[] {
  const { project, shot } = input;
  if (!shot) {
    return [row("storyboard_shot_card", "The frame matches its shot card.", "not checkable", "shot list", true, "composition", [], false, "The frame's shot is not in the shot list.")];
  }
  const usable = input.references.filter((reference) => reference.approved && reference.lineage === "current");
  const ids = (role: string, entityCode?: string) => usable.filter((reference) => reference.role === role && (!entityCode || reference.entityCode === entityCode)).map((reference) => reference.assetId);
  const brief = storyboardBrief(project, shot);
  const source = `shot ${shot.code}`;
  const items: IndependentChecklistItem[] = [
    row("storyboard_shot_size", "Shot size and camera angle match the shot card.", `${shot.shotSize}; ${shot.cameraAngle}; ${shot.lens} lens.`, source, true, "composition"),
    row("storyboard_composition", "The arrangement of people, objects and place matches the shot card.", shot.composition, source, true, "composition"),
    row("storyboard_screen_positions", "Each person and key object is on the planned side of the frame (screen-left / screen-right / foreground / background).", shot.screenPosition, source, true, "composition"),
    row("storyboard_action", "The frame shows the planned instant of action.", shot.action, source, true, "continuity"),
    row("storyboard_eyeline", "Where each person looks matches the shot card.", shot.eyeline, source, false, "composition"),
    // Depth of field is a lens decision that keyframes and video reproduce from the shot's lens; Nano Banana
    // rarely renders it on request (SH001_04, 9 attempts). The storyboard must get placement right; focus is advisory.
    ...(shot.focus ? [row("storyboard_focus", "Note only (never changes the verdict): the planes the shot card calls sharp and soft are rendered that way.", shot.focus, source, false, "composition")] : []),
    row("storyboard_people_count", "The number of people visible is exactly as planned: the named cast plus only the unnamed extras the shot card lists, with nobody else.", forQc(brief.peopleLine), `${source} cast`, true, "composition"),
  ];
  // An insert shows only hands or a shoulder: the face cannot be judged, so identity is advisory there.
  const insert = /insert/i.test(shot.shotSize);
  for (const person of brief.people) {
    const identityIds = ids("character_identity", person.code);
    items.push(row(
      `identity_${person.code}`,
      `${person.name} is the same person as the reference pictures labelled ${person.code}: face shape, eyes, hair, skin tone and apparent age.`,
      insert ? `Only ${person.name}'s hands, sleeve or shoulder: skin tone and sleeve match the ${person.code} references.` : `${person.name}, about ${person.ageYears} years old, matching the ${person.code} reference views.`,
      `character ${person.code}`,
      !insert,
      "identity",
      identityIds,
      identityIds.length > 0,
      identityIds.length ? undefined : `No accepted reference view of ${person.code} is attached.`,
    ));
    const costumeIds = ids("approved_costume", person.look);
    items.push(row(
      `costume_${person.code}`,
      `${person.name} wears the look ${person.look} shown in its costume picture (state changes the shot card names, such as wet or torn, are allowed). ${FRAMING_RULE}`,
      `${person.garments || person.look}${person.state ? `. In this shot: ${forQc(person.state)}.` : "."}`,
      `look ${person.look}`,
      true,
      "continuity",
      costumeIds,
      costumeIds.length > 0 || Boolean(person.garments),
      costumeIds.length || person.garments ? undefined : `No accepted costume picture of ${person.look} is attached.`,
    ));
  }
  if (brief.props.length) {
    const propIds = ids("prop");
    items.push(row(
      "storyboard_props",
      "Each named object is visible and matches its prop picture (shape, colour, wear, any printed text). A small detail of an object (a dent, a printed line) too small to see at this shot size is a pass for that detail.",
      brief.props.map((prop) => `${prop.name} (${prop.code})${prop.states.length ? `, in this shot: ${prop.states.join("; ")} (this state is expected and differs from the prop picture)` : ""}${prop.placement ? `; where it must be: ${prop.placement} (an object in the wrong place, e.g. outside instead of inside, fails)` : ""}`).join("; "),
      `${source} props`,
      true,
      "continuity",
      propIds,
    ));
  }
  const sceneIds = ids("scene_key");
  if (brief.setRule) {
    // The set must not drift between frames (SH001_01: dark varnished walls against the whitewashed cabin of its key).
    items.push(row(
      "storyboard_set_continuity",
      "The place is the same set as the scene key: wall material and colour, floor, windows, doors and fixed objects on the same sides. Light and camera angle may differ; the set may not.",
      brief.setRule,
      `location ${shot.locationCode} + scene key`,
      true,
      "continuity",
      sceneIds,
      sceneIds.length > 0,
      sceneIds.length ? undefined : "No accepted scene key is attached.",
    ));
  }
  items.push(row(
    "storyboard_scene_light",
    "Time of day, key light, practical lights, colour and weather match the scene key.",
    brief.lightLine || "The scene key's light.",
    `scene ${shot.sceneCode}`,
    true,
    "lighting",
    sceneIds,
    sceneIds.length > 0 || Boolean(brief.lightLine),
    sceneIds.length || brief.lightLine ? undefined : "No accepted scene key is attached.",
  ));
  items.push(row(
    "storyboard_text",
    shot.textInFrame
      ? "The required words are readable and correctly spelled; any other text is only printed text that belongs on a named prop."
      : "No caption, subtitle, brand logo, watermark or added lettering. Text printed on a named prop is allowed if correctly spelled and consistent with the story; prop text too small or angled to read is fine.",
    brief.textRule,
    source,
    true,
    "composition",
  ));
  if (brief.storyExpected.trim()) {
    items.push(row(
      "storyboard_story_consistency",
      "Nothing in the frame contradicts the story: country and region, period, the ages of anyone shown, and any readable text, dates or numbers.",
      brief.storyExpected,
      `scene ${shot.sceneCode} + project setting/period`,
      true,
      "continuity",
      sceneIds,
    ));
  }
  if (shot.storyboardReason === "match_cut" && shot.matchCutWith) {
    const matched = ids("storyboard");
    items.push(row(
      "storyboard_match_cut",
      `Camera height and frame geometry match shot ${shot.matchCutWith}, so the two frames cut together.`,
      `Same framing as ${shot.matchCutWith}.`,
      source,
      false,
      "composition",
      matched,
      matched.length > 0,
      matched.length ? undefined : `The frame of ${shot.matchCutWith} is not attached.`,
    ));
  }
  return items;
}

export const KEYFRAME_QC_CHECKLIST_VERSION = "keyframe_v1";
const SHOT_FRAME_TYPES = new Set(["storyboard_frame", "keyframe_first", "keyframe_middle", "keyframe_last", "frame_patch"]);

/** Frames stored under their shot code (entityCode = shot code). */
export function isShotFrame(deliverableType: string): boolean {
  return SHOT_FRAME_TYPES.has(deliverableType);
}

/**
 * Keyframe checklist (keyframe_v1): the same shot-card rows as a storyboard frame (identity and look per person,
 * props, scene light, screen sides, text, story), plus the frame requirement Charith's strategy row gives.
 */
export function buildKeyframeSemanticItems(input: {
  project: ProjectFixture;
  shot: ProjectFixture["shots"][number] | undefined;
  references: ApprovedReference[];
  position?: string;
}): IndependentChecklistItem[] {
  const rows = buildStoryboardSemanticItems(input).filter((item) => item.item !== "storyboard_match_cut");
  const frame = input.shot ? input.project.keyframes.find((entry) => entry.shotCode === input.shot!.code && entry.position === input.position) : undefined;
  const board = input.references.filter((reference) => reference.approved && reference.lineage === "current" && reference.role === "storyboard").map((reference) => reference.assetId);
  rows.unshift(row(
    "keyframe_requirement",
    `The ${input.position ?? "requested"} frame shows exactly what the video strategy asks for at that point of the shot.`,
    frame?.requirement ?? "not checkable",
    input.shot ? `keyframe ${input.shot.code} ${input.position ?? ""}`.trim() : "keyframe request",
    true,
    "continuity",
    board,
    Boolean(frame),
    frame ? undefined : "No keyframe request for this shot and position.",
  ));
  // With an accepted storyboard frame attached, composition is judged against it as well as the shot card.
  if (board.length) {
    const composition = rows.find((item) => item.item === "storyboard_composition");
    if (composition) composition.referenceAssetIds = board;
  }
  return rows;
}
