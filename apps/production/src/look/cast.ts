import type { ProjectFixture } from "../schemas.ts";

type Character = ProjectFixture["characters"][number];

/** Characters that get identity images (design, views, expressions, costumes): seen, and one person. */
export function getsIdentityImages(character: Character): boolean {
  return character.appears !== "unseen" && character.group !== true;
}

export function imagedCharacters(project: ProjectFixture): Character[] {
  return project.characters.filter(getsIdentityImages);
}

/** Costumes that get a picture: those worn by a character with identity images. */
export function imagedCostumes(project: ProjectFixture): ProjectFixture["costumes"] {
  const codes = new Set(imagedCharacters(project).map((c) => c.code));
  return project.costumes.filter((costume) => codes.has(costume.characterCode));
}

function sceneIndex(project: ProjectFixture, code: string | undefined): number {
  return code ? project.scenes.findIndex((scene) => scene.code === code) : -1;
}

/** Scene-bound marks visible in this scene (an injury from SC005 on, a bandage from SC006 on). */
export function sceneMarksFor(project: ProjectFixture, character: Character, sceneCode: string): Character["marks"] {
  const here = sceneIndex(project, sceneCode);
  if (here < 0) return [];
  return (character.sceneMarks ?? []).filter((mark) => {
    const from = mark.fromScene ? sceneIndex(project, mark.fromScene) : 0;
    const until = mark.untilScene ? sceneIndex(project, mark.untilScene) : Number.POSITIVE_INFINITY;
    return here >= from && here <= until;
  });
}

/**
 * The scene whose key lights this shot. Normally the shot's own scene; for an intercut shot at another location
 * (SC004 cabin, intercut with the track) the nearest scene at that location with the same time of day, so the
 * frame gets the right place and light.
 */
export function lightSceneFor(project: ProjectFixture, shot: { sceneCode: string; locationCode: string }): ProjectFixture["scenes"][number] | undefined {
  const own = project.scenes.find((scene) => scene.code === shot.sceneCode);
  if (!own || own.locationCode === shot.locationCode) return own;
  const index = project.scenes.indexOf(own);
  const candidates = project.scenes
    .filter((scene) => scene.locationCode === shot.locationCode)
    .sort((a, b) => Math.abs(project.scenes.indexOf(a) - index) - Math.abs(project.scenes.indexOf(b) - index));
  return candidates.find((scene) => scene.timeOfDay === own.timeOfDay) ?? candidates[0] ?? own;
}
