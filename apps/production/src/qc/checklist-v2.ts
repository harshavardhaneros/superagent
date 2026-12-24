import { isLowKeyLight } from "../image/low-key-grade.ts";
import { setDressingFor } from "../prompts/storyboard-brief.ts";
import { locationStoryContext, propStoryContext, sceneStoryContext } from "../prompts/story-context.ts";
import type { DeliverableType, ProjectFixture } from "../schemas.ts";
import { buildCharacterDesignSemanticItems } from "./character-design-checklist.ts";
import { resolveCharacterDesignChecklistVersion } from "./task-qc-registry.ts";
import { buildCostumeSemanticItems } from "./costume-checklist.ts";
import { buildExpressionImageChecklist } from "./expression-checklist.ts";
import { buildLocationSemanticItems } from "./location-checklist.ts";
import { buildPropSemanticItems } from "./prop-checklist.ts";
import { adjustReferenceViewChecks } from "./reference-view-checklist.ts";
import { buildReferenceViewSemanticItems } from "./reference-view-semantic.ts";
import { buildSceneKeySemanticItems } from "./scene-key-checklist.ts";
import { buildKeyframeSemanticItems, buildStoryboardSemanticItems } from "./storyboard-checklist.ts";
import { isCloseShot } from "../prompts/storyboard-brief.ts";

export interface ApprovedReference {
  assetId: string;
  sha256: string;
  role: string;
  approved: boolean;
  lineage: "current" | "stale";
  deliverableType: string;
  view?: string;
  /** Whose picture this is (character, costume, prop, location or scene code). */
  entityCode?: string;
}

export interface IndependentChecklistItem {
  item: string;
  description: string;
  expected: string;
  source: string;
  mustPass: boolean;
  checkable: boolean;
  kind: "technical" | "identity" | "continuity" | "composition" | "lighting";
  referenceAssetIds: string[];
  unavailableReason?: string;
}

const TECHNICAL: Array<Omit<IndependentChecklistItem, "referenceAssetIds">> = [
  item("image_readable", "The file is a readable image.", "A complete PNG or JPEG that decodes.", "image file", true, "technical"),
  item("aspect_ratio", "The frame matches the requested aspect ratio.", "Width and height stay within 8 percent of the requested ratio.", "asset specification", true, "technical"),
  item("not_blank", "The image is not blank or near-blank.", "Luminance standard deviation is at least 2.", "CPU measurement", true, "technical"),
  item("no_unwanted_text", "No unwanted burned-in text.", "No high-contrast glyph band in the margins.", "CPU measurement", true, "technical"),
  item("no_watermark", "No corner watermark or extra border.", "Corners match the surrounding background.", "CPU measurement", true, "technical"),
  item("colour_match", "Palette matches the approved scene key when one applies.", "Mean colour stays within 40 RGB units of the scene key.", "approved scene key", false, "technical"),
];

function item(
  id: string,
  description: string,
  expected: string,
  source: string,
  mustPass: boolean,
  kind: IndependentChecklistItem["kind"],
  checkable = true,
  referenceAssetIds: string[] = [],
  unavailableReason?: string,
): IndependentChecklistItem {
  return { item: id, description, expected, source, mustPass, checkable, kind, referenceAssetIds, unavailableReason };
}

function gap(id: string, description: string, source: string, reason: string, kind: IndependentChecklistItem["kind"], mustPass = true): IndependentChecklistItem {
  return item(id, description, "not checkable", source, mustPass, kind, false, [], reason);
}

function blankFact(value: string | undefined): boolean {
  return !value || /^\s*(tbd|todo|unknown|n\/a|not specified)\s*$/i.test(value);
}

function approved(references: ApprovedReference[], role?: string): ApprovedReference[] {
  return references.filter((reference) => reference.approved && reference.lineage === "current" && (role === undefined || reference.role === role));
}

function styleBibleItems(project: ProjectFixture): IndependentChecklistItem[] {
  const fs = project.filmStyle;
  const parts = [
    fs.vocabulary,
    ...(fs.palette ?? []),
    ...(fs.rules ?? []),
    fs.grain,
    fs.contrast,
    fs.lensSet?.length ? `Lenses: ${fs.lensSet.join(", ")}.` : "",
    fs.portraitAspectRatio ? `Portrait ratio ${fs.portraitAspectRatio}.` : "",
    fs.sceneAspectRatio ? `Scene ratio ${fs.sceneAspectRatio}.` : "",
  ].filter((part): part is string => Boolean(part && String(part).trim().length > 3));
  if (parts.length < 2) return [];
  return [item("film_style", "Visual style matches the project style bible.", parts.join(" "), "style bible", true, "composition", true, [])];
}

function characterForDeliverable(
  project: ProjectFixture,
  deliverableType: DeliverableType,
  entityCode?: string,
): ProjectFixture["characters"][number] | undefined {
  if (!entityCode) return undefined;
  const direct = project.characters.find((entry) => entry.code === entityCode);
  if (direct) return direct;
  if (deliverableType === "costume_reference" || deliverableType === "costume_edit") {
    const costume = project.costumes.find((entry) => entry.code === entityCode);
    if (costume) return project.characters.find((entry) => entry.code === costume.characterCode);
  }
  return undefined;
}

function deliverableRequiresCharacterCard(type: DeliverableType): boolean {
  return type === "character_design" || type === "character_reference_sheet" || type === "expression_set";
}

/** Checklist from approved project facts. A blank or TBD fact stays on the list as not checkable. */
/** Story facts (country, period, ages, text) that the picture must not contradict; see prompts/story-context.ts. */
function storyItem(id: string, expected: string, source: string, referenceAssetIds: string[]): IndependentChecklistItem[] {
  if (!expected.trim()) return [];
  return [{
    item: id,
    description: "Nothing in the picture contradicts the story: country and region, period, the ages of anyone shown, and any readable text, dates, numbers or crests.",
    expected,
    source,
    mustPass: true,
    checkable: true,
    kind: "continuity",
    referenceAssetIds,
  }];
}

export function buildImageChecklist(input: {
  deliverableType: DeliverableType;
  project: ProjectFixture;
  entityCode?: string;
  shotCode?: string;
  expressionId?: string;
  referenceView?: string;
  references: ApprovedReference[];
}): IndependentChecklistItem[] {
  const character = characterForDeliverable(input.project, input.deliverableType, input.entityCode);
  const shot = input.project.shots.find((entry) => entry.code === input.shotCode);
  const identityRefs = approved(input.references, "character_identity").map((reference) => reference.assetId);
  let specific = checklistFor(input.deliverableType, input.project, input.entityCode, shot?.code, input.references, input.expressionId, input.referenceView);
  if (input.deliverableType === "character_reference_sheet" && input.referenceView) {
    specific = adjustReferenceViewChecks(specific, input.referenceView);
  }
  const technical = TECHNICAL.map((entry) => ({
    ...entry,
    referenceAssetIds: entry.item === "colour_match" ? approved(input.references, "scene_key").map((reference) => reference.assetId) : [],
    mustPass: entry.item === "colour_match"
      // On a close-up or insert the frame's content (a manila file, a face) sets the mean colour, not the room,
      // so the measured distance to a wide scene key is advisory; storyboard_scene_light judges the light.
      ? approved(input.references, "scene_key").length > 0 && !(PHOTOGRAPHIC_FRAME.has(input.deliverableType) && shot && isCloseShot(shot.shotSize))
      // Margin/corner contrast heuristics are built for plain-background studio images. On a
      // photographic environment (roof lines, window frames, wires) they misfire, so they are
      // advisory there and the reviewer's visual no-text check below decides.
      : (PHOTOGRAPHIC_ENVIRONMENT.has(input.deliverableType) || PHOTOGRAPHIC_FRAME.has(input.deliverableType) || VISUALLY_JUDGED_PROP.has(input.deliverableType)) && (entry.item === "no_unwanted_text" || entry.item === "no_watermark")
        ? false
        : entry.mustPass,
    checkable: entry.item === "colour_match" ? approved(input.references, "scene_key").length > 0 : true,
    unavailableReason: entry.item === "colour_match" && approved(input.references, "scene_key").length === 0 ? "No current approved scene key is attached." : undefined,
  }));
  if (deliverableRequiresCharacterCard(input.deliverableType) && !character) {
    return [...technical, gap("identity_matches_reference", "Identity matches the approved character.", "character card", "No character card is on the project.", "identity")];
  }
  if (PHOTOGRAPHIC_ENVIRONMENT.has(input.deliverableType)) {
    specific = [...specific, {
      item: "no_visible_text_or_watermark",
      description: "No burned-in caption, lettering, logo, signature or watermark anywhere in the image (signage that is part of the set is allowed only if the card names it).",
      expected: "No added text, logo or watermark.",
      source: "asset specification",
      mustPass: true,
      checkable: true,
      kind: "composition" as const,
      referenceAssetIds: [],
    }];
  }
  return [...technical, ...specific];
}

const PHOTOGRAPHIC_ENVIRONMENT = new Set<string>(["location_design", "scene_key"]);
/** Prop pictures: the reviewer's prop_only_the_object row judges text and watermarks; pixel flags only advise. */
const VISUALLY_JUDGED_PROP = new Set<string>(["prop_reference"]);
/** Full film frames: the margin/corner heuristics are advisory; the frame's own text item decides (a phone screen may be required text). */
const PHOTOGRAPHIC_FRAME = new Set<string>(["storyboard_frame", "keyframe_first", "keyframe_middle", "keyframe_last", "frame_patch"]);

function resolvePropForAsset(
  project: ProjectFixture,
  entityCode: string | undefined,
  shotCode: string | undefined,
  type?: DeliverableType,
): ProjectFixture["props"][number] | undefined {
  if (entityCode) {
    const direct = project.props.find((entry) => entry.code === entityCode);
    if (direct) return direct;
  }
  // A prop deliverable is judged only against its own prop card — never a shot's first prop.
  if (type === "prop_reference" || type === "prop_reference_sheet") return undefined;
  const shot = shotCode ? project.shots.find((entry) => entry.code === shotCode) : undefined;
  const code = shot?.propCodes?.[0];
  return code ? project.props.find((entry) => entry.code === code) : undefined;
}

function resolveCostumeForAsset(project: ProjectFixture, entityCode: string | undefined): ProjectFixture["costumes"][number] | undefined {
  if (!entityCode) return undefined;
  const direct = project.costumes.find((entry) => entry.code === entityCode);
  if (direct) return direct;
  // Character-code lookup only when it is unambiguous; never pick the first of several looks.
  const forCharacter = project.costumes.filter((entry) => entry.characterCode === entityCode);
  return forCharacter.length === 1 ? forCharacter[0] : undefined;
}

function resolveLocationForAsset(
  project: ProjectFixture,
  entityCode: string | undefined,
  shot: ProjectFixture["shots"][number] | undefined,
): ProjectFixture["locations"][number] | undefined {
  if (entityCode) {
    const direct = project.locations.find((entry) => entry.code === entityCode);
    if (direct) return direct;
    const scene = project.scenes?.find((entry) => entry.code === entityCode);
    if (scene) return project.locations.find((entry) => entry.code === scene.locationCode);
  }
  return shot?.locationCode ? project.locations.find((entry) => entry.code === shot.locationCode) : undefined;
}

function resolveSceneForAsset(
  project: ProjectFixture,
  entityCode: string | undefined,
  shot: ProjectFixture["shots"][number] | undefined,
): ProjectFixture["scenes"][number] | undefined {
  if (entityCode) {
    const direct = project.scenes?.find((entry) => entry.code === entityCode);
    if (direct) return direct;
  }
  return shot?.sceneCode ? project.scenes?.find((entry) => entry.code === shot.sceneCode) : undefined;
}

function checklistFor(
  type: DeliverableType,
  project: ProjectFixture,
  entityCode: string | undefined,
  shotCode: string | undefined,
  references: ApprovedReference[],
  expressionId?: string,
  referenceView?: string,
): IndependentChecklistItem[] {
  const shot = project.shots.find((entry) => entry.code === shotCode);
  const character =
    characterForDeliverable(project, type, entityCode)
    ?? (type === "costume_reference" || type === "costume_edit"
      ? project.characters.find((entry) => entry.code === resolveCostumeForAsset(project, entityCode)?.characterCode)
      : undefined);
  const costume = resolveCostumeForAsset(project, entityCode);
  const prop = resolvePropForAsset(project, entityCode, shotCode, type);
  const location = resolveLocationForAsset(project, entityCode, shot);
  const scene = resolveSceneForAsset(project, entityCode, shot);
  const identityIds = approved(references, "character_identity").map((reference) => reference.assetId);
  const costumeIds = approved(references, "approved_costume").map((reference) => reference.assetId);
  const propIds = approved(references, "prop").map((reference) => reference.assetId);
  const locationIds = approved(references, "location").map((reference) => reference.assetId);
  const sceneIds = approved(references, "scene_key").map((reference) => reference.assetId);
  const views = new Set(approved(references, "character_identity").map((reference) => reference.view).filter(Boolean));

  const identity = character
    ? [
        item("identity_matches_reference", "Facial identity matches the approved reference.", `${character.presentation}, ${character.faceShape} face, ${character.eyes}.`, `character ${character.code}`, identityIds.length > 0, "identity", identityIds.length > 0, identityIds, identityIds.length ? undefined : "No current approved identity reference is attached."),
        item("age_appearance", "Apparent age matches the character card.", `${character.ageYears} years.`, `character ${character.code}`, true, "identity", true, identityIds),
        item("body_proportions", "Build matches the character card.", character.build, `character ${character.code}`, true, "identity", !blankFact(character.build), identityIds, blankFact(character.build) ? "Build is not specified." : undefined),
        item("skin_tone", "Skin tone matches the character card.", character.skinTone, `character ${character.code}`, true, "identity", !blankFact(character.skinTone), identityIds),
        item("eye_colour", "Eyes match the character card.", character.eyes, `character ${character.code}`, true, "identity", !blankFact(character.eyes), identityIds),
        item("hair_style", "Hairstyle and length match the character card.", character.hair, `character ${character.code}`, true, "identity", !blankFact(character.hair), identityIds),
        item(
          "mark_side",
          "Identifying marks sit on the character's own side.",
          character.marks.length ? character.marks.map((mark) => `${mark.description} on own ${mark.ownSide} ${mark.placement}`).join("; ") : "No mark is specified.",
          `character ${character.code} marks`,
          true,
          "identity",
          character.marks.length > 0 && character.marks.every((mark) => mark.ownSide !== "unspecified"),
          identityIds,
          character.marks.length === 0 ? "No mark is recorded, so side cannot be checked." : character.marks.some((mark) => mark.ownSide === "unspecified") ? "A mark side is unspecified." : undefined,
        ),
      ]
    : [gap("identity_matches_reference", "Facial identity matches the approved reference.", "character card", "The character card is missing.", "identity")];

  if (type === "character_design" && character) {
    const items = buildCharacterDesignSemanticItems({
      project,
      character,
      identityIds,
      checklistVersion: resolveCharacterDesignChecklistVersion(),
    });
    // The "your photos" way in: the design must be the uploaded person. Must-pass, judged against the uploads.
    const uploads = approved(references, "user_upload").map((reference) => reference.assetId);
    if (uploads.length) {
      items.unshift({
        item: "identity_matches_upload",
        description: `The design is the same real person as the uploaded photos of ${character.name}: face shape, eyes, nose, mouth, brows, skin tone, hairline and hair.`,
        expected: "The same person as every attached user_upload photo, not a look-alike, not beautified, aged or de-aged.",
        source: `user uploads for ${character.code}`,
        mustPass: true,
        kind: "identity",
        referenceAssetIds: uploads,
        checkable: true,
      });
    }
    return items;
  }

  if (type === "character_reference_sheet" && character) {
    return buildReferenceViewSemanticItems({
      project,
      character,
      referenceView: referenceView ?? references.find((ref) => ref.view)?.view,
      identityIds,
    });
  }

  if (type === "expression_set" && character && expressionId) {
    const hasBibleRow = project.expressions?.some((entry) => entry.characterCode === character.code && entry.id === expressionId);
    if (hasBibleRow) {
      return buildExpressionImageChecklist({
        project,
        characterCode: character.code,
        expressionId,
        references,
      });
    }
    const eyeline = shot?.eyeline ?? "";
    const headRequired = /head (tilt|drop|turn|lower)/i.test(eyeline);
    const named = expressionExpectation(project, shot, expressionId, character?.code);
    return [
      ...identity,
      item("expression_match", "The expression matches the shot requirement.", named.expected, named.source, true, "continuity", named.checkable, identityIds, named.reason),
      item("expression_framing", "Framing suits this expression asset.", shot?.shotSize ? `Expression portrait; shot context ${shot.shotSize}.` : "Close-up portrait: face readable.", shot ? `shot ${shot.code}` : "expression card", true, "composition", true, identityIds),
      item("gaze_direction", "Gaze matches the shot eyeline.", eyeline || "not checkable", shot ? `shot ${shot.code} eyeline` : "shot card", true, "composition", Boolean(eyeline) && !blankFact(eyeline), identityIds),
      item("head_direction", "Head orientation.", headRequired ? eyeline : "A head tilt is not required unless the shot says the head moves.", shot ? `shot ${shot.code}` : "shot card", headRequired, "composition", true, identityIds),
    ];
  }
  if (type === "expression_set") {
    return identity;
  }

  if (type === "costume_reference" || type === "costume_edit") {
    return buildCostumeSemanticItems({ character, costume, identityIds, costumeIds });
  }

  if (type === "prop_reference" || type === "prop_reference_sheet") {
    const requireScale = Boolean(prop?.scaleCue && !blankFact(prop.scaleCue));
    return [
      ...buildPropSemanticItems({ prop, propIds, requireScaleCues: requireScale }),
      ...storyItem("prop_story_consistency", prop ? propStoryContext(project, prop).expected : "", prop ? `prop ${prop.code} + project setting/period` : "prop card", propIds),
    ];
  }

  // The set's own objects must be the accepted props, in their place: the set is sent with every frame.
  const dressing = location ? setDressingFor(project, location.code) : [];
  const dressingRow = dressing.length && (type === "location_design" || type === "scene_key")
    ? [item(
      "set_dressing_matches_props",
      "Every object that belongs to this place is present, in its place, and is the same object as its prop picture (shape, material, colour). A different design of the object (e.g. a black box lamp instead of a brass globe lantern) fails. An object the scene's own light leaves too dark to make out is a pass, never not_visible: judge what the light shows.",
      dressing.map(({ prop, place }) => `${prop.name}: ${place}`).join("; "),
      `location ${location!.code} set dressing`,
      true,
      "continuity",
      propIds.length > 0,
      propIds,
      propIds.length ? undefined : "The set-dressing prop pictures are not attached.",
    )]
    : [];

  if (type === "location_design" || type === "location_reference_sheet") {
    return [
      ...buildLocationSemanticItems({ location, scene, locationIds, sceneIds }),
      ...dressingRow,
      ...storyItem("location_story_consistency", location ? locationStoryContext(project, location).expected : "", location ? `location ${location.code} + project setting/period` : "location card", locationIds),
    ];
  }

  if (type === "scene_key") {
    return [
      ...buildSceneKeySemanticItems({ location, scene, shot, locationIds, sceneIds, identityIds, propIds }),
      ...dressingRow,
      // A one-source scene ("almost black, only the flame") must be dark in its key: every frame takes the key's
      // light. SC003's first key showed a readable room in neutral fill and its frame copied that fill 6 times.
      ...(scene && isLowKeyLight(`${scene.lightDirection} ${scene.colourTemperature} ${scene.practicalLights.join(" ")}`)
        ? [item(
          "low_key_darkness",
          "The scene is lit by one small source only: the picture is dark. Only what that source reaches is lit, in its colour; the rest of the room is near-black, its shapes barely readable. An evenly readable room, or any neutral, blue or daylight fill, fails.",
          `${scene.colourTemperature} ${scene.lightDirection}`,
          `scene ${scene.code} light`,
          true,
          "lighting",
          true,
          sceneIds,
        )]
        : []),
      ...storyItem("scene_story_consistency", scene ? sceneStoryContext(project, scene).expected : "", scene ? `scene ${scene.code} + project setting/period` : "scene card", sceneIds),
    ];
  }

  if (type === "storyboard_frame") {
    return buildStoryboardSemanticItems({ project, shot, references });
  }
  if (type === "keyframe_first" || type === "keyframe_middle" || type === "keyframe_last" || type === "frame_patch") {
    // The position (first / middle / last / frame_patch) is stored as the asset's view.
    return buildKeyframeSemanticItems({ project, shot, references, position: expressionId ?? (type === "frame_patch" ? "frame_patch" : type.replace("keyframe_", "")) });
  }

  return [
    item("shot_composition", "Composition matches the shot card.", shot?.composition ?? "not checkable", shot ? `shot ${shot.code}` : "shot card", true, "composition", Boolean(shot), []),
    item("framing", "Framing matches the shot size.", shot?.shotSize ?? "not checkable", shot ? `shot ${shot.code}` : "shot card", true, "composition", Boolean(shot?.shotSize)),
    item("camera_angle", "Camera angle matches the shot card.", shot ? `${shot.cameraAngle}, ${shot.lens}` : "not checkable", shot ? `shot ${shot.code}` : "shot card", true, "composition", Boolean(shot)),
    item("character_positions", "Characters occupy the planned positions.", shot?.screenPosition ?? "not checkable", shot ? `shot ${shot.code}` : "shot card", true, "composition", Boolean(shot), identityIds),
    item("screen_side", "Screen-left and screen-right placement match the shot.", shot?.screenPosition ?? "not checkable", shot ? `shot ${shot.code}` : "shot card", true, "composition", Boolean(shot)),
    item("facing_direction", "Facing direction matches the shot.", shot?.composition ?? "not checkable", shot ? `shot ${shot.code}` : "shot card", true, "composition", Boolean(shot), identityIds),
    item("eyeline", "Eyeline matches the shot card.", shot?.eyeline ?? "not checkable", shot ? `shot ${shot.code}` : "shot card", true, "composition", Boolean(shot?.eyeline)),
    item("action_moment", "The required action is visible.", shot?.action ?? "not checkable", shot ? `shot ${shot.code}` : "shot card", true, "continuity", Boolean(shot?.action)),
    item("required_props", "Required props are present.", shot?.propCodes.join(", ") || "not checkable", shot ? `shot ${shot.code}` : "shot card", true, "continuity", Boolean(shot?.propCodes.length), propIds, shot?.propCodes.length && propIds.length === 0 ? "No current approved prop reference is attached." : undefined),
    item("scene_continuity", "The frame continues the approved scene key.", scene?.colourTemperature ?? "not checkable", scene ? `scene ${scene.code}` : "scene card", true, "lighting", sceneIds.length > 0, sceneIds, sceneIds.length ? undefined : "No current approved scene key is attached."),
  ];
}

function expressionExpectation(project: ProjectFixture, shot: ProjectFixture["shots"][number] | undefined, expressionId?: string, characterCode?: string): { expected: string; source: string; checkable: boolean; reason?: string } {
  if (expressionId && characterCode) {
    const def = project.expressions?.find((entry) => entry.characterCode === characterCode && entry.id === expressionId);
    if (def) {
      return {
        expected: `${def.facialMuscles} Eyes: ${def.eyes}. Brows: ${def.eyebrows}. Mouth: ${def.mouth}. Unchanged: ${def.unchanged.join("; ")}.`,
        source: `expression bible ${characterCode} ${def.id}`,
        checkable: true,
      };
    }
  }
  if (!shot) return { expected: "not checkable", source: "shot card", checkable: false, reason: "No shot action is recorded." };
  const frame = project.keyframes.find((item) => item.shotCode === shot.code && item.position === "first");
  if (expressionId === "neutral") {
    return frame
      ? { expected: frame.requirement, source: `${shot.code} opening keyframe`, checkable: true }
      : { expected: "not checkable", source: "keyframe card", checkable: false, reason: "No opening-frame requirement is recorded." };
  }
  if (expressionId === "looking_down") {
    return { expected: `${shot.eyeline} A head tilt is not required.`, source: `${shot.code} eyeline`, checkable: !blankFact(shot.eyeline) };
  }
  if (expressionId === "noticing") {
    return { expected: shot.action, source: `${shot.code} action`, checkable: !blankFact(shot.action) };
  }
  return { expected: shot.action, source: `shot ${shot.code}`, checkable: Boolean(shot.action) };
}
