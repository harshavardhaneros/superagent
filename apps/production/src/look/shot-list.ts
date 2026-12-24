/**
 * Shot-list QC: server rules a shot list must meet before any storyboard frame is drawn.
 *
 * The shot list and storyboard plan are Rishi's step 6 (Harsha doc, section A and D.5). The image module
 * only reads them. These rules are checked in code, not left to a prompt (team rule 4): a shot can only use
 * the cast, looks, props and location its scene already has in the world bible, and a frame is drawn only
 * for the shot types WP4 names (text in frame, match cuts, exact compositions, hero shots).
 */
import type { ProjectFixture } from "../schemas.ts";

export type ShotListIssue = { shot: string; rule: string; message: string; severity: "error" | "warning" };

export type ShotListReport = {
  ok: boolean;
  shots: number;
  storyboardFrames: number;
  scenesWithoutShots: string[];
  errors: ShotListIssue[];
  warnings: ShotListIssue[];
};

/** Share of shots that may be storyboarded before the plan is flagged (WP4: "the rest go to video from references"). */
export const MAX_STORYBOARD_SHARE = 0.5;

export function validateShotList(project: ProjectFixture): ShotListReport {
  const issues: ShotListIssue[] = [];
  const add = (shot: string, rule: string, message: string, severity: "error" | "warning" = "error") => issues.push({ shot, rule, message, severity });
  const scenes = new Map(project.scenes.map((scene) => [scene.code, scene]));
  const shotCodes = new Set<string>();
  const nameOf = (code: string) => project.characters.find((character) => character.code === code)?.name ?? code;

  for (const shot of project.shots) {
    if (shotCodes.has(shot.code)) add(shot.code, "unique_code", "Shot code is used twice.");
    shotCodes.add(shot.code);
    const scene = scenes.get(shot.sceneCode);
    if (!scene) {
      add(shot.code, "scene_exists", `Scene ${shot.sceneCode} is not in the world bible.`);
      continue;
    }
    if (shot.locationCode !== scene.locationCode && !(scene.intercutLocationCodes ?? []).includes(shot.locationCode)) {
      add(shot.code, "location_matches_scene", `Location ${shot.locationCode} is not this scene's location ${scene.locationCode}${scene.intercutLocationCodes?.length ? ` or an intercut location (${scene.intercutLocationCodes.join(", ")})` : ""}.`);
    }
    const sceneCast = new Set(scene.characterCodes ?? []);
    for (const code of shot.characterCodes) {
      if (!sceneCast.has(code)) add(shot.code, "cast_on_screen_in_scene", `${code} is not on screen in ${scene.code}.`);
    }
    for (const code of shot.characterCodes) {
      const character = project.characters.find((entry) => entry.code === code);
      if (character?.appears === "unseen") add(shot.code, "unseen_not_in_frame", `${nameOf(code)} is heard only; leave them out of characterCodes (put the line in dialogue).`);
      if (character?.group) add(shot.code, "group_as_extras", `${nameOf(code)} is a crowd; list it in extras (e.g. "${code}: about 15 waving from the train windows"), not in characterCodes.`);
    }
    if (shot.costumeCodes.length !== shot.characterCodes.length) {
      add(shot.code, "one_look_per_character", `${shot.characterCodes.length} character(s) but ${shot.costumeCodes.length} look(s).`);
    }
    const sceneLooks = new Set(scene.costumeCodes ?? []);
    shot.costumeCodes.forEach((look, index) => {
      const costume = project.costumes.find((entry) => entry.code === look);
      const character = shot.characterCodes[index];
      if (!costume) return add(shot.code, "look_exists", `Look ${look} is not in the world bible.`);
      if (character && costume.characterCode !== character) add(shot.code, "look_belongs_to_character", `Look ${look} belongs to ${costume.characterCode}, not ${character}.`);
      if (!sceneLooks.has(look)) add(shot.code, "look_matches_scene", `Look ${look} is not the look ${scene.code} uses.`);
    });
    const sceneProps = new Set(scene.propCodes ?? []);
    for (const code of shot.propCodes) {
      if (!sceneProps.has(code)) add(shot.code, "prop_in_scene", `${code} is not a prop of ${scene.code}.`);
    }
    if (shot.characterCodes.length > 1) {
      const missing = shot.characterCodes.filter((code) => !new RegExp(`\\b(${code}|${nameOf(code)})\\b`, "i").test(shot.screenPosition));
      if (missing.length) add(shot.code, "screen_position_names_everyone", `Screen position does not place ${missing.join(", ")}.`);
      if (!/screen[- ]?(left|right|centre|center)|left|right|centre|center|foreground|background/i.test(shot.screenPosition)) {
        add(shot.code, "screen_position_has_sides", "Screen position names no side or depth.");
      }
    }
    if (shot.needsImage) {
      if (!shot.storyboardReason) add(shot.code, "storyboard_reason", "A storyboard frame needs a reason: text_in_frame, match_cut, exact_composition or hero_shot.");
      if (shot.storyboardReason === "text_in_frame" && !shot.textInFrame) add(shot.code, "text_in_frame_words", "A text-in-frame shot must give the exact words.");
      if (shot.storyboardReason === "match_cut") {
        if (!shot.matchCutWith) add(shot.code, "match_cut_target", "A match cut must name the shot it matches.");
        else if (!project.shots.some((other) => other.code === shot.matchCutWith)) add(shot.code, "match_cut_target", `${shot.matchCutWith} is not a shot.`);
      }
    } else if (shot.storyboardReason) {
      add(shot.code, "reason_without_frame", "The shot has a storyboard reason but needsImage is false.", "warning");
    }
    // Where every prop is (a lantern on its hook inside vs in a hand outside) is decided in the plan, not by the
    // image model: a drawn frame must place each prop, unless it is set dressing resting at its home here.
    for (const line of shot.propPlacements ?? []) {
      const code = /^([A-Z][A-Z0-9_]+):/.exec(line)?.[1];
      if (!code || !shot.propCodes.includes(code)) add(shot.code, "placement_names_shot_prop", `Placement "${line.slice(0, 60)}" must start with one of this shot's prop codes ("PROP_X: where").`);
    }
    if (shot.needsImage) {
      for (const code of shot.propCodes) {
        const prop = project.props.find((entry) => entry.code === code);
        const written = shot.propPlacements?.some((line) => line.startsWith(`${code}:`));
        const atHome = (prop?.staging === "set_dressing" || prop?.staging === "set_piece") && prop.home && (!/^[A-Z][A-Z0-9_]+:/.test(prop.home) || prop.home.startsWith(`${shot.locationCode}:`));
        if (!written && !atHome) add(shot.code, "prop_placed", `Say where ${code} is in this instant (propPlacements "${code}: held in X's own left hand" or "${code}: on its hook beside the door, inside").`);
      }
      if (project.locations.find((entry) => entry.code === shot.locationCode)?.layout.some((line) => /:/.test(line)) && !shot.cameraFacing && !/insert|extreme close/i.test(shot.shotSize)) {
        add(shot.code, "camera_facing", "The set has a floor plan: say which way the camera faces (cameraFacing), so fixed things land on the right side.", "warning");
      }
    }
    if (shot.textInFrame && shot.storyboardReason !== "text_in_frame") {
      add(shot.code, "text_without_reason", "Text in frame is given but the reason is not text_in_frame.", "warning");
    }
  }

  const scenesWithoutShots = project.scenes.filter((scene) => !project.shots.some((shot) => shot.sceneCode === scene.code)).map((scene) => scene.code);
  // The shot plan is written by this module from the script (the hand-off brings no shot list): every scene is covered.
  for (const code of scenesWithoutShots) add(code, "every_scene_has_a_shot", `Scene ${code} has no shot.`);
  // Too big to carry: pictured as a set piece in its place, never on a tabletop (the fallen tree became a diorama).
  const usedProps = new Set(project.shots.flatMap((shot) => shot.propCodes));
  for (const prop of project.props.filter((entry) => usedProps.has(entry.code))) {
    if (!prop.staging) add(prop.code, "prop_staging", `Give ${prop.code} a staging in propPlan: hand, set_dressing or set_piece.`, "warning");
    else if (prop.staging !== "hand" && !prop.home) add(prop.code, "prop_home", `${prop.code} is ${prop.staging}: give its home ("LOC_X: where it stays").`);
    else if (prop.staging === "set_dressing" && !project.locations.some((location) => prop.home!.startsWith(`${location.code}:`))) {
      add(prop.code, "prop_home", `${prop.code} is set dressing: its home must start with the location code ("LOC_X: where it stays"), so the set is drawn with it.`);
    }
    if (prop.staging !== "set_piece" && looksLikeSetPiece(prop)) add(prop.code, "set_piece", `${prop.code} looks too big to carry (${prop.name}); stage it as set_piece unless it really is hand-held.`, "warning");
  }
  const storyboardFrames = project.shots.filter((shot) => shot.needsImage).length;
  if (project.shots.length && storyboardFrames / project.shots.length > MAX_STORYBOARD_SHARE) {
    add("*", "storyboard_share", `${storyboardFrames} of ${project.shots.length} shots are storyboarded; WP4 draws only marked shots.`, "warning");
  }
  const errors = issues.filter((issue) => issue.severity === "error");
  return { ok: errors.length === 0, shots: project.shots.length, storyboardFrames, scenesWithoutShots, errors, warnings: issues.filter((issue) => issue.severity === "warning") };
}

/** Vehicles, trees, buildings and other things nobody carries. A hint only: the planner decides the staging. */
export function looksLikeSetPiece(prop: { name: string; description: string }): boolean {
  return /\b(train|locomotive|engine|truck|lorry|bus|car|tram|boat|ship|ferry|aeroplane|airplane|tree|trunk|boulder|rock ?fall|landslide|building|hut|shed|bridge|wall|gate|tower|statue)\b/i.test(`${prop.name} ${prop.description.split(/[;.]/)[0]}`);
}
