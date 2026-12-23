/**
 * One storyboard shot, resolved against the world bible: who is in frame in which look, the scene's light,
 * the props, and the words that must (or must not) be readable.
 *
 * The prompt (recipes.ts buildStoryboardPrompt) and the QC checklist (qc/storyboard-checklist.ts) both read
 * this, so the generator and the reviewer are held to the same facts. The reviewer never sees the prompt.
 */
import type { ProjectFixture, SceneKeyBrief, StoryboardShot } from "../schemas.ts";
import { sceneStoryContext } from "./story-context.ts";
import { splitCostumeGarments } from "../qc/entity-binding.ts";

/** Base garments plus only the scene states that name this shot's scene; placeholder phrases removed. */
function garmentsForScene(garments: string[], footwear: string, sceneCode: string): string {
  const clean = (text: string) => text.replace(/,?\s*as described in [a-z ]+/gi, "").trim();
  const { base, sceneVariants } = splitCostumeGarments(garments);
  const here = sceneVariants.filter((part) => part.includes(sceneCode)).map((part) => `${clean(part).replace(/\s*(?:\band\b|,)?\s*\bSC\d{3}\b/g, "").replace(/\s+/g, " ").trim()} (in this scene)`);
  return [...base.map(clean), clean(footwear), ...here].filter((part) => part.length > 2 && !/^as described/i.test(part)).join("; ");
}

/** What every window shows at the scene's time (shared with the scene-key recipe). */
export function windowLine(scene: SceneKeyBrief): string {
  const tod = scene.timeOfDay.toLowerCase();
  const rain = scene.weather && /rain/i.test(scene.weather) ? " with rain streaks on the glass" : "";
  const outside = /night|midnight/.test(tod)
    ? `black night${rain}; no daylight, no sky glow except faint street or moonlight; trees and buildings outside are near-black silhouettes`
    : /evening|dusk|twilight/.test(tod)
      ? `deep blue-grey dusk, nearly dark${rain}; no sunlit or bright green foliage; anything outside is a dark silhouette`
      : /morning|dawn/.test(tod)
        ? `soft early daylight${rain}`
        : "";
  return outside ? `Every window and every doorway to the outside shows ${outside}. The room is darker than Image 1 accordingly.` : "";
}

/** Vehicles: painted panels are where the model writes pseudo-lettering (the PRJ_1147 truck's header board). */
export function isVehicleProp(prop: { name?: string; code: string }): boolean {
  return /\b(truck|lorry|bus|car|motorcycle|bike|vehicle|auto-?rickshaw|scooter|van|tempo)\b/i.test(`${prop.name ?? ""} ${prop.code.replace(/_/g, " ")}`);
}

export const VEHICLE_LETTERING_LINE = "Decorative painted patterns, stripes and colours are fine, but there are no letters, words, numbers or script anywhere on the vehicle except a small, angled number plate.";

/** True for shots tighter than a medium: inserts and close-ups. The scene key (a wide room) must not set their framing. */
export function isCloseShot(shotSize: string): boolean {
  return /\b(close|insert|ecu|mcu|macro)\b/i.test(shotSize);
}

/** What the frame edges cut, by shot size: models ignore the bare words "close-up" when given wide references. */
export function framingGuide(shot: StoryboardShot): string {
  const size = shot.shotSize.toLowerCase();
  const people = shot.characterCodes.length;
  let edges: string;
  if (/extreme close|ecu|macro/.test(size)) edges = "The object fills most of the frame; nothing else in the room is visible beyond a soft edge of the surface it lies on. No face.";
  else if (/insert/.test(size)) edges = "Only the object and the hands (plus a shoulder edge if the composition names one) fill the frame, seen from very close; no face, almost none of the room.";
  else if (/medium close/.test(size)) edges = people ? "The person is cut at mid-chest: head and shoulders fill the upper two-thirds of the frame; little of the room is visible." : "The objects fill the frame from close range.";
  else if (/close/.test(size)) edges = people ? "Head and the top of the shoulders only; the face fills most of the frame height." : "The objects fill the frame from close range.";
  else if (/medium wide/.test(size)) edges = "People are cut at the knees; the place around them is visible.";
  else if (/medium/.test(size)) edges = `${people > 1 ? "Each person is" : "The person is"} cut at the waist or hips; legs and feet are outside the frame.`;
  else edges = "Full bodies with the place around them.";
  const depth = shot.focus || /out of focus|soft|blurred|sharp in the foreground|foreground .*sharp/i.test(shot.composition)
    // "Out of focus" alone is ignored by the model (SH001_04, 3 attempts); lens terms and the visible effect are not.
    ? " Very shallow depth of field, as from a wide-open aperture (f/1.4): the focus is locked on what the composition calls sharp; everything it calls out of focus or soft is visibly blurred by the lens (soft edges, smeared detail, background bokeh) while staying recognisable. Do not render every plane sharp."
    : "";
  return `FRAMING FIRST: ${shot.shotSize}. ${edges}${depth}${shot.focus ? ` Focus: ${shot.focus}` : ""}`;
}

export type StoryboardPerson = {
  code: string;
  name: string;
  ageYears: number;
  look: string;
  /** What the look-development costume shows, for the reviewer to compare. */
  garments: string;
  state?: string;
};

export type StoryboardBrief = {
  shot: StoryboardShot;
  scene?: ProjectFixture["scenes"][number];
  people: StoryboardPerson[];
  props: Array<{ code: string; name: string }>;
  peopleLine: string;
  lightLine: string;
  textLine: string;
  /** What QC checks for text; textLine is the prompt's wording and may carry generation hints. */
  textRule: string;
  storyLines: string[];
  storyExpected: string;
};

export function storyboardBrief(project: ProjectFixture, shot: StoryboardShot): StoryboardBrief {
  const scene = project.scenes.find((entry) => entry.code === shot.sceneCode);
  const people: StoryboardPerson[] = shot.characterCodes.map((code, index) => {
    const character = project.characters.find((entry) => entry.code === code);
    const costume = project.costumes.find((entry) => entry.code === shot.costumeCodes[index]);
    const state = shot.characterStates?.find((line) => line.startsWith(`${code}:`))?.slice(code.length + 1).trim();
    return {
      code,
      name: character?.name ?? code,
      ageYears: character?.ageYears ?? 0,
      look: costume?.code ?? shot.costumeCodes[index] ?? "",
      garments: costume ? garmentsForScene(costume.garments, costume.footwear, shot.sceneCode) : "",
      state,
    };
  });
  const props = shot.propCodes.map((code) => ({ code, name: project.props.find((entry) => entry.code === code)?.name ?? code }));
  const insert = /insert/i.test(shot.shotSize);
  const extras = shot.extras?.length
    ? ` Also, unnamed and not a cast member: ${shot.extras.join("; ")}. Nobody else is visible.`
    : " Nobody else is visible.";
  const peopleLine = people.length && insert
    ? `Only part of ${people.map((person) => `${person.name} (wearing ${person.garments || person.look})`).join(" and ")} is in frame: hands, sleeve or shoulder as the composition says; no face. Nobody else.`
    : people.length
    ? `Exactly ${people.length} named ${people.length === 1 ? "person is" : "people are"} in frame: ${people.map((person) => `${person.name} (${person.ageYears}, wearing ${person.garments || person.look}${person.state ? `; ${person.state}` : ""})`).join("; ")}.${extras}`
    : "No person's face is in frame; at most a hand or shoulder where the composition names one.";
  const lightLine = scene
    ? `Light: ${scene.timeOfDay}, ${scene.setting ?? ""} ${scene.lightDirection}. Practical lights: ${scene.practicalLights.join("; ")}. Colour: ${scene.colourTemperature}.${scene.weather && !/not specified|where script implies|period weather/i.test(scene.weather) ? ` Weather: ${scene.weather}.` : ""}${scene.setting !== "exterior" ? ` ${windowLine(scene).replace(" The room is darker than Image 1 accordingly.", "")}` : ""}`.replace(/\s+/g, " ").trim()
    : "";
  // Text that belongs to a named object (a police form's printed header, a vehicle's number plate) is part of
  // that object, not added text. Captions, subtitles, watermarks and brand logos are never allowed.
  const textProps = shot.propCodes
    .map((code) => project.props.find((entry) => entry.code === code))
    .filter((prop): prop is ProjectFixture["props"][number] => Boolean(prop) && /\b(file|statement|form|document|letter|report|newspaper|sign|board|label|truck|lorry|bus|car|motorcycle|bike|vehicle|phone)\b/i.test(`${prop!.name ?? ""} ${prop!.code}`));
  // Generated lettering is where the model misspells ("Poice", "A.R. Rohmen"): keep it to the few words that matter.
  const documents = textProps.filter((prop) => /\b(file|statement|form|document|letter|report|newspaper)\b/i.test(`${prop.name ?? ""} ${prop.code}`));
  const vehicles = textProps.filter((prop) => /\b(truck|lorry|bus|car|motorcycle|bike|vehicle)\b/i.test(`${prop.name ?? ""} ${prop.code}`));
  const named = textProps.map((prop) => prop.name ?? prop.code).join(", ");
  // Prompt hint. Nano copies a prop picture's printed text well and invents badly ("Poice", "A.R. Rohmen"):
  // ask it to copy, never to write new lines. Vehicles stay plain (their painted boards came out garbled).
  const propHint = [
    documents.length ? ` Copy the printed text of ${documents.map((prop) => prop.name ?? prop.code).join(" and ")} exactly as it appears in its picture; add no new lines of writing.` : "",
    vehicles.length ? ` ${vehicles.map((prop) => prop.name ?? prop.code).join(" and ")}: ${VEHICLE_LETTERING_LINE}` : "",
  ].join("");
  const textLine = shot.textInFrame
    ? `The only added readable text in the frame is exactly: "${shot.textInFrame}", sharp and correctly spelled where the composition puts it.${propHint} No captions, subtitles, brand logos or watermark.`
    : `No captions, subtitles, brand logos, watermark or added lettering.${propHint}`;
  // QC rule (what the frame must satisfy). Never a generation hint.
  const textRule = [
    shot.textInFrame ? `The words "${shot.textInFrame}" are readable and spelled exactly.` : "No caption, subtitle, brand logo, watermark or added lettering.",
    named ? `Text printed on ${named} is part of those objects: where it is readable it is correctly spelled and consistent with the prop picture and the story's place and year; where it is too small or angled to read, that is fine.` : "",
    "Garbled or misspelled lettering anywhere fails.",
  ].filter(Boolean).join(" ");
  const story = scene ? sceneStoryContext(project, scene) : { promptLines: [], expected: "" };
  return { shot, scene, people, props, peopleLine, lightLine, textLine, textRule, storyLines: story.promptLines, storyExpected: story.expected };
}
