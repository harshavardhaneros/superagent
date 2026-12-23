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
    if (shot.locationCode !== scene.locationCode) {
      add(shot.code, "location_matches_scene", `Location ${shot.locationCode} is not this scene's location ${scene.locationCode}.`);
    }
    const sceneCast = new Set(scene.characterCodes ?? []);
    for (const code of shot.characterCodes) {
      if (!sceneCast.has(code)) add(shot.code, "cast_on_screen_in_scene", `${code} is not on screen in ${scene.code}.`);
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
    if (shot.textInFrame && shot.storyboardReason !== "text_in_frame") {
      add(shot.code, "text_without_reason", "Text in frame is given but the reason is not text_in_frame.", "warning");
    }
  }

  const scenesWithoutShots = project.scenes.filter((scene) => !project.shots.some((shot) => shot.sceneCode === scene.code)).map((scene) => scene.code);
  for (const code of scenesWithoutShots) add(code, "every_scene_has_a_shot", `Scene ${code} has no shot.`, "warning");
  const storyboardFrames = project.shots.filter((shot) => shot.needsImage).length;
  if (project.shots.length && storyboardFrames / project.shots.length > MAX_STORYBOARD_SHARE) {
    add("*", "storyboard_share", `${storyboardFrames} of ${project.shots.length} shots are storyboarded; WP4 draws only marked shots.`, "warning");
  }
  const errors = issues.filter((issue) => issue.severity === "error");
  return { ok: errors.length === 0, shots: project.shots.length, storyboardFrames, scenesWithoutShots, errors, warnings: issues.filter((issue) => issue.severity === "warning") };
}
