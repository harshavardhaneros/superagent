import type { Character } from "../schemas.ts";
import { ownWords, screenSideWhenFacingCamera } from "../prompts/recipes.ts";

/** Plain character-card text for QC packets. Not a generation prompt. */
export function characterCardSummary(character: Character): string {
  const { subject, possessive } = ownWords(character);
  const marks = character.marks.map((mark) => {
    const screen = mark.ownSide === "left" || mark.ownSide === "right"
      ? `, on ${screenSideWhenFacingCamera(mark.ownSide)} when ${subject.toLowerCase()} faces the camera`
      : "";
    const id = mark.id ? `${mark.id}: ` : "";
    return `${id}${mark.description} on ${possessive} own-${mark.ownSide} ${mark.placement}${screen}`;
  }).join("; ");
  const height = character.heightCm ? ` Height ${character.heightCm} cm.` : "";
  const personality = character.personality?.length ? ` Personality: ${character.personality.join(", ")}.` : "";
  return [
    `${character.name}, ${character.presentation}, age ${character.ageYears}.${height}`,
    `${character.skinTone} skin, ${character.faceShape} face, ${character.eyes}.`,
    `Hair: ${character.hair}. Build: ${character.build}.`,
    personality,
    marks ? `Required marks: ${marks}.` : "No mark is recorded.",
    character.appearance,
  ].join(" ");
}