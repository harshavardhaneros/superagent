import { ownWords } from "../prompts/recipes.ts";
import type { Character, ProjectFixture } from "../schemas.ts";

export interface CharacterBrief {
  characterCode: string;
  fixedIdentity: string[];
  unspecifiedDesign: string[];
  costumes: Array<{ code: string; storyDay: string; garments: string[] }>;
  storyDependentChanges: string[];
}

const UNSPECIFIED = [
  "Hair part and how the waves sit, within shoulder-length naturally wavy black hair.",
  "Natural brow weight, with no stylised makeup.",
  "Nose and lip shape, which the record does not specify.",
  "Plain studio clothes for the identity portrait. Story costumes stay on the costume sheet.",
];

export function characterBrief(project: ProjectFixture, character: Character): CharacterBrief {
  const fixedIdentity = [
    `${character.ageYears} years old`,
    character.presentation,
    `${character.skinTone} skin`,
    `${character.faceShape} face`,
    character.eyes,
    character.hair,
    `${character.build} build`,
    character.appearance,
    ...character.marks.map((mark) => `${mark.description} on ${ownWords(character).possessive} own ${mark.ownSide} ${mark.placement}`),
  ];
  const costumes = project.costumes
    .filter((costume) => costume.characterCode === character.code)
    .map((costume) => ({ code: costume.code, storyDay: costume.storyDay, garments: costume.garments }));
  const storyDependentChanges = storyChanges(project, character.code);
  return { characterCode: character.code, fixedIdentity, unspecifiedDesign: [...UNSPECIFIED], costumes, storyDependentChanges };
}

function storyChanges(project: ProjectFixture, characterCode: string): string[] {
  const changes: string[] = [];
  for (const shot of project.shots) {
    if (!shot.characterCodes.includes(characterCode)) continue;
    if (/\b(hurt|injured|wound|blood|scar|wet|torn|dirty|stained)\b/i.test(`${shot.action} ${shot.composition}`)) {
      changes.push(`${shot.code}: ${shot.action}`);
    }
  }
  return changes;
}

export interface RequiredExpression {
  id: string;
  label: string;
  evidence: string;
}

/** Expressions from the World Bible, or shot/keyframe inference when no bible list exists. */
export function requiredExpressions(project: ProjectFixture, character: Character): RequiredExpression[] {
  // A world-handoff project's expressions come from its story list (expressions.story.json, expression-maker).
  if (project.worldHandoffBinding && !(project.expressions?.length)) {
    return [];
  }
  const bible = (project.expressions ?? []).filter((entry) => entry.characterCode === character.code);
  // The story list is the whole truth for a hand-off project: a character it leaves out has no expressions,
  // rather than inferred ones that nothing will ever generate (which blocked that character's costume).
  if (project.worldHandoffBinding && !bible.length) return [];
  if (bible.length) {
    return bible.map((entry) => ({
      id: entry.id,
      label: entry.label ?? entry.id,
      evidence: [
        ...(entry.sceneEvidence?.length ? [`Story: ${entry.sceneEvidence.join("; ")}.`] : []),
        entry.facialMuscles,
        `Eyes: ${entry.eyes}.`,
        `Brows: ${entry.eyebrows}.`,
        `Mouth: ${entry.mouth}.`,
        `Intensity: ${entry.intensity}.`,
        `Unchanged: ${entry.unchanged.join("; ")}.`,
        `Must not change: ${entry.mustNotChange.join("; ")}.`,
      ].join(" "),
    }));
  }
  const found: RequiredExpression[] = [];
  const shots = project.shots.filter((shot) => shot.characterCodes.includes(character.code));
  for (const frame of project.keyframes) {
    const shot = shots.find((item) => item.code === frame.shotCode);
    if (!shot) continue;
    if (/\b(before|calm|neutral)\b/i.test(frame.requirement)) {
      found.push({ id: "neutral", label: "neutral", evidence: `${frame.shotCode} ${frame.position} keyframe: ${frame.requirement}` });
    }
  }
  for (const shot of shots) {
    if (/\bnotice[ds]?\b/i.test(shot.action)) {
      found.push({ id: "noticing", label: "just noticed", evidence: `${shot.code} action: ${shot.action}` });
    }
    if (/looks down/i.test(shot.eyeline)) {
      found.push({ id: "looking_down", label: "looking down", evidence: `${shot.code} eyeline: ${shot.eyeline}` });
    }
    for (const [id, pattern] of [["happy", /\bhappy\b/i], ["sad", /\bsad\b/i], ["angry", /\bangry\b/i], ["surprised", /\bsurprised\b/i]] as const) {
      if (pattern.test(`${shot.action} ${shot.eyeline}`)) {
        found.push({ id, label: id, evidence: `${shot.code} action: ${shot.action}` });
      }
    }
  }
  const unique = new Map<string, RequiredExpression>();
  for (const item of found) if (!unique.has(item.id)) unique.set(item.id, item);
  if (unique.size === 0) {
    return [{ id: "neutral", label: "neutral", evidence: "No expression cue is written for this character, so only a neutral face is required." }];
  }
  return [...unique.values()];
}
