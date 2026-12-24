/**
 * One storyboard shot, resolved against the world bible: who is in frame in which look, the scene's light,
 * the props, and the words that must (or must not) be readable.
 *
 * The prompt (recipes.ts buildStoryboardPrompt) and the QC checklist (qc/storyboard-checklist.ts) both read
 * this, so the generator and the reviewer are held to the same facts. The reviewer never sees the prompt.
 */
import { lightSceneFor, sceneMarksFor } from "../look/cast.ts";
import type { ProjectFixture, SceneKeyBrief, StoryboardShot } from "../schemas.ts";
import { propStatesForShot, sceneStoryContext } from "./story-context.ts";
import { propRequiresVisibleText, splitCostumeGarments } from "../qc/entity-binding.ts";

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

/** Outdoor scene keys: the sky and the land carry the time of day (no windows to talk about). */
export function exteriorSkyLine(scene: SceneKeyBrief): string {
  const tod = scene.timeOfDay.toLowerCase();
  // A key light that names the sun must read as sunlight: Nano Banana otherwise keeps the reference's flat overcast day.
  const sunlit = /\b(sun|sunlight|sunrise|sunset|sunbeam|golden hour)\b/i.test(scene.lightDirection) && !/night|midnight/.test(tod);
  const sun = sunlit
    ? " Direct sunlight, not an overcast or flat grey day: the sun is low, its warm light comes from one side, warm bright highlights fall where it lands, and objects cast clear long shadows; the sky near the sun glows warm."
    : "";
  return baseSkyLine(tod) + sun;
}

function baseSkyLine(tod: string): string {
  if (/night|midnight/.test(tod)) return "Outdoors at night: black or deep blue-black sky, no daylight; the landscape is dark, lit only by the practical lights named above.";
  if (/evening|dusk|twilight/.test(tod)) return "Outdoors at dusk: deep blue-grey sky, nearly dark; the land is in shadow.";
  if (/dawn/.test(tod)) return "Outdoors at dawn: low first light on the horizon; long shadows; the land still partly in blue shade.";
  if (/morning/.test(tod)) return "Outdoors in the morning: clear early daylight, low sun, long shadows.";
  return "";
}

/** Vehicles: painted panels are where the model writes pseudo-lettering (the PRJ_1147 truck's header board). */
export function isVehicleProp(prop: { name?: string; code: string }): boolean {
  return /\b(truck|lorry|bus|car|motorcycle|bike|vehicle|auto-?rickshaw|scooter|van|tempo|train|locomotive|tram|boat|ship|ferry)\b/i.test(`${prop.name ?? ""} ${prop.code.replace(/_/g, " ")}`);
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
  props: Array<{ code: string; name: string; description: string; states: string[]; placement?: string; staging?: string }>;
  /** The fixed set: same place as the scene key, fixed things where the floor plan puts them. Empty for close shots without a set. */
  setLine: string;
  /** What QC checks for the set (the reviewer compares the frame with the scene key). */
  setRule: string;
  peopleLine: string;
  lightLine: string;
  textLine: string;
  /** What QC checks for text; textLine is the prompt's wording and may carry generation hints. */
  textRule: string;
  storyLines: string[];
  storyExpected: string;
};

/** "PASSENGERS: about 15 waving" -> the crowd's card and the look it wears in this scene. Plain text is kept. */
export function expandGroupExtra(project: ProjectFixture, sceneCode: string, entry: string): string {
  const m = /^([A-Z][A-Z0-9_]+)\s*:?\s*(.*)$/.exec(entry.trim());
  const group = m ? project.characters.find((character) => character.code === m[1] && character.group) : undefined;
  if (!group) return entry;
  const scene = project.scenes.find((row) => row.code === sceneCode);
  const look = project.costumes.find((costume) => costume.characterCode === group.code && (scene?.costumeCodes ?? []).includes(costume.code))
    ?? project.costumes.find((costume) => costume.characterCode === group.code);
  return [`${group.name}${m![2] ? ` (${m![2]})` : ""}`, group.appearance.replace(/^[^:]+:\s*a group\.\s*/i, ""), look ? `wearing ${look.garments.join(", ")}` : ""]
    .filter(Boolean).join(", ");
}

export function storyboardBrief(project: ProjectFixture, shot: StoryboardShot): StoryboardBrief {
  // The light of the place the shot is at (an intercut shot is lit like its own location).
  const scene = lightSceneFor(project, shot);
  const people: StoryboardPerson[] = shot.characterCodes.map((code, index) => {
    const character = project.characters.find((entry) => entry.code === code);
    const costume = project.costumes.find((entry) => entry.code === shot.costumeCodes[index]);
    const written = shot.characterStates?.find((line) => line.startsWith(`${code}:`))?.slice(code.length + 1).trim();
    // Scene-bound marks (an injury from SC005 on) are part of this person in this scene, on their own side.
    const pos = character ? (character.gender ? (/\b(man|boy)$/.test(character.gender) ? "his" : "her") : "their") : "their";
    const say = (mark: { description: string; placement: string; ownSide?: string }) => {
      const where = mark.placement.trim();
      // "wrapped around own right wrist" already names the side; "forearm" does not.
      if (/\bown\s+(left|right)\b/i.test(where)) return `${mark.description}, ${where.replace(/\bown\b/i, `${pos} own`)}`;
      return mark.ownSide === "left" || mark.ownSide === "right" ? `${mark.description} on ${pos} own ${mark.ownSide} ${where}` : `${mark.description} on ${pos} ${where}`;
    };
    // Permanent marks (a scar, a mole) belong to the person in every shot where that part of the body is in frame.
    const permanent = (character?.marks ?? []).map((mark) => `${say(mark)} (visible whenever that part is in frame)`);
    const marks = character ? [...permanent, ...sceneMarksFor(project, character, shot.sceneCode).map(say)] : [];
    const state = [written, ...marks].filter(Boolean).join("; ") || undefined;
    return {
      code,
      name: character?.name ?? code,
      ageYears: character?.ageYears ?? 0,
      look: costume?.code ?? shot.costumeCodes[index] ?? "",
      garments: costume ? garmentsForScene(costume.garments, costume.footwear, shot.sceneCode) : "",
      state,
    };
  });
  // Each prop with the state it is in at this point of the story (a lantern cracked from SC005 on).
  const props = shot.propCodes.map((code) => {
    const prop = project.props.find((entry) => entry.code === code);
    return {
      code,
      name: prop?.name ?? code,
      description: prop?.description ?? "",
      states: prop ? propStatesForShot(project, prop, shot) : [],
      placement: propPlacementFor(shot, prop),
      staging: prop?.staging,
    };
  });
  const { setLine, setRule } = setLinesFor(project, shot);
  const insert = /insert/i.test(shot.shotSize);
  const extras = shot.extras?.length
    ? ` Also, unnamed and not a cast member: ${shot.extras.map((entry) => expandGroupExtra(project, shot.sceneCode, entry)).join("; ")}. Nobody else is visible.`
    : " Nobody else is visible.";
  const peopleLine = people.length && insert
    ? `Only part of ${people.map((person) => `${person.name} (wearing ${person.garments || person.look}${person.state ? `; ${person.state}` : ""})`).join(" and ")} is in frame: hands, sleeve or shoulder as the composition says; no face. Nobody else.`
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
    // Words that must be read get their own text_in_frame shot (an insert). In any other shot Nano garbles
    // them at that size ("CLPIK CEBEPTI"), so their words stay unreadable there: angled away or too small.
    ...(shot.textInFrame ? [] : shot.propCodes
      .map((code) => project.props.find((entry) => entry.code === code))
      .filter((prop): prop is ProjectFixture["props"][number] => Boolean(prop) && propRequiresVisibleText(prop!.description))
      .map((prop) => ` The words on ${/'s\b/.test(prop.name ?? "") ? "" : "the "}${prop.name ?? prop.code} are not readable in this shot: its face or screen is angled away from camera or too small to read; never draw letters on it here.`)),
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
  return { shot, scene, people, props, setLine, setRule, peopleLine, lightLine, textLine, textRule, storyLines: story.promptLines, storyExpected: story.expected };
}

/**
 * Where a prop is in this shot: the shot card's own placement wins; a set-dressing or set-piece prop otherwise
 * stays at its home in its own location (a lantern on its hook). A hand prop with no placement says nothing.
 */
export function propPlacementFor(shot: StoryboardShot, prop: ProjectFixture["props"][number] | undefined): string | undefined {
  if (!prop) return undefined;
  const written = shot.propPlacements?.find((line) => line.startsWith(`${prop.code}:`))?.slice(prop.code.length + 1).trim();
  if (written) return written;
  if ((prop.staging === "set_dressing" || prop.staging === "set_piece") && prop.home) {
    const [where, place] = /^([A-Z][A-Z0-9_]+):\s*(.*)$/.exec(prop.home)?.slice(1) ?? [undefined, prop.home];
    if (!where || where === shot.locationCode) return place;
  }
  return undefined;
}

/**
 * The fixed set of a shot (ViMax keeps a room consistent by never redrawing it from text: the place picture is
 * the main reference). Wide and medium shots are told the scene key is this exact place, with the hand-off floor
 * plan's fixed features; close shots only keep its materials and colours.
 */
function setLinesFor(project: ProjectFixture, shot: StoryboardShot): { setLine: string; setRule: string } {
  const location = project.locations.find((entry) => entry.code === shot.locationCode);
  if (!location) return { setLine: "", setRule: "" };
  // Fixed features with a position; the room size line and features the script leaves unplaced are not drawn as rules.
  const fixed = location.layout.filter((line) => /:/.test(line) && !/does not say/i.test(line)).map((line) => line.replace(/\s*\([^)]*\)/g, ""));
  const facing = shot.cameraFacing ? ` Camera direction in this set: ${shot.cameraFacing}.` : "";
  // An insert or extreme close-up shows almost none of the room: a set line only invites the room into frame
  // (SH001_02's phone shrank to a quarter of the frame with the cabin sharp behind it).
  if (/insert|extreme close|\becu\b|macro/i.test(shot.shotSize)) return { setLine: "", setRule: "" };
  if (isCloseShot(shot.shotSize)) {
    return {
      setLine: `Whatever of ${location.name} shows behind or around the subject has the same materials and colours as in the scene key (walls, wood, paint, floor): never a different wall colour or material.${facing}`,
      setRule: `Any visible part of ${location.name} has the same wall, floor and material colours as the scene key.${facing}`,
    };
  }
  return {
    setLine: `The place is exactly ${location.name} as in the attached scene key: the same walls with the same material and colour, the same floor, ceiling, windows and doors, and every fixed object in the same place. Do not repaint, re-panel or rearrange it; only add the people and the objects named here.${fixed.length ? ` Fixed layout of ${location.name}: ${fixed.join("; ")}.` : ""}${facing}`,
    setRule: `The same place as the scene key: walls of the same material and colour, the same floor, windows and doors, and the fixed objects on the same sides${fixed.length ? ` (${fixed.join("; ")})` : ""}.${facing} The light may differ; the set may not.`,
  };
}

/**
 * Set dressing that belongs to a location: props staged `set_dressing` whose home names that location
 * ("LOC_X: on its hook right of the door"). The location design and every scene key draw them from their prop
 * pictures, so the set and the prop never disagree (The Last Signal v2: the cabin was designed with a
 * made-up black box lamp, the prop is a brass globe lantern, and every cabin frame had to fight both).
 */
export function setDressingFor(project: ProjectFixture, locationCode: string): Array<{ prop: ProjectFixture["props"][number]; place: string }> {
  return project.props.flatMap((prop) => {
    if (prop.staging !== "set_dressing" || !prop.home) return [];
    const match = /^([A-Z][A-Z0-9_]+):\s*(.*)$/.exec(prop.home);
    return match && match[1] === locationCode ? [{ prop, place: match[2]! }] : [];
  });
}
