/**
 * Story context for environment and prop pictures: where and when the film is set, which era the
 * scenes using this item belong to, how old any named character shown in it is in that era, and what
 * visible text must agree with.
 *
 * Why: the 2026-12-22 PRJ_1147 audit found props and locations that passed QC while contradicting the
 * story — a "present-day" photo of Rohan showing a 55-year-old, a UK witness form dated 2023, a 2024
 * case-file number for a 2011 disappearance, US road markings in Mumbai. Neither the prompt nor the
 * QC packet carried country, era or ages, so neither could get them right. Both now read this one
 * builder, so the generator and the reviewer are held to the same facts.
 */
import type { ProjectFixture } from "../schemas.ts";

type Era = "present" | "flashback";

export type StoryContext = {
  /** Lines for the generation prompt. */
  promptLines: string[];
  /** One paragraph for the QC checklist's `expected` text; empty when nothing is known. */
  expected: string;
  era?: Era;
};

const INDIAN_PLACES = /\b(mumbai|delhi|bengaluru|bangalore|kolkata|chennai|hyderabad|pune|india|indian|kerala|goa)\b/i;

function sceneEra(scene: ProjectFixture["scenes"][number]): Era | undefined {
  const text = `${scene.purpose ?? ""} ${scene.continuityNotes ?? ""}`;
  if (/FLASHBACK/i.test(text)) return "flashback";
  if (/\bPRESENT\b/i.test(text)) return "present";
  return undefined;
}

/** The flashback year and how many years earlier it is, read from the project's period text. */
export function storyYears(project: ProjectFixture): { flashbackYear?: number; gapYears?: number; presentYear?: number } {
  const period = `${project.period ?? ""} ${project.synopsis ?? ""}`;
  const flashbackYear = Number(/\b(19|20)\d{2}\b/.exec(period)?.[0]) || undefined;
  const gapYears = Number(/(\d{1,2})\s+years?\s+(earlier|ago|before)/i.exec(period)?.[1]) || undefined;
  return { flashbackYear, gapYears, presentYear: flashbackYear && gapYears ? flashbackYear + gapYears : undefined };
}

function eraOf(project: ProjectFixture, sceneCodes: string[]): Era | "both" | undefined {
  const eras = new Set(project.scenes.filter((s) => sceneCodes.includes(s.code)).map(sceneEra).filter(Boolean));
  if (eras.size === 2) return "both";
  return [...eras][0];
}

function characterHomeEra(project: ProjectFixture, code: string): Era | "both" | undefined {
  return eraOf(project, project.scenes.filter((s) => s.characterCodes?.includes(code)).map((s) => s.code));
}

export function placeLine(project: ProjectFixture): string {
  const setting = project.setting?.trim();
  if (!setting) return "";
  const indian = INDIAN_PLACES.test(`${setting} ${project.synopsis ?? ""}`);
  return indian
    ? `Setting: ${setting}, India. Every object, document, vehicle, sign, road marking and building is Indian, not American or British.`
    : `Setting: ${setting}.`;
}

export function eraLine(project: ProjectFixture, era: Era | "both" | undefined): string {
  const { flashbackYear, presentYear } = storyYears(project);
  if (era === "flashback" && flashbackYear) return `Period: ${flashbackYear} (flashback). Everything is period-correct for ${flashbackYear}; nothing newer.`;
  if (era === "present") return `Period: present day${presentYear ? ` (${presentYear})` : ""}.`;
  if (era === "both" && flashbackYear) return `Period: seen in ${flashbackYear} and in the present day; nothing that dates it after ${flashbackYear}.`;
  return "";
}

/**
 * Named characters shown in a picture of a prop, with their age at the moment the picture shows.
 * Names are read from the prop's name first (the description also names onlookers: "a woman Ananya
 * does not recognise"). A photo of a flashback-era character, unless it says "older", is dated to the
 * flashback year, and everyone in it is aged to that same year so the age gap between them holds.
 */
function peopleLines(project: ProjectFixture, name: string, description: string): string[] {
  const { flashbackYear, gapYears } = storyYears(project);
  const named = (text: string) => project.characters.filter((character) => {
    const first = character.name.split(/\s+/).find((part) => part.length > 2 && !/^(young|old|inspector|dr|doctor)$/i.test(part));
    return first && character.ageYears && new RegExp(`\\b${first}\\b`, "i").test(text);
  });
  let people = named(name);
  if (!people.length) people = named(description);
  // One entry per person: a variant (ANANYA_YOUNG) and its adult self share a first name.
  const byFirst = new Map<string, ProjectFixture["characters"][number]>();
  for (const character of people) {
    const first = character.name.split(/\s+/).find((part) => part.length > 2 && !/^(young|old|inspector|dr|doctor)$/i.test(part))!;
    const current = byFirst.get(first);
    if (!current || (characterHomeEra(project, current.code) !== "present" && characterHomeEra(project, character.code) === "present")) byFirst.set(first, character);
  }
  if (!byFirst.size) return [];
  const wantsOlder = /\b(older|today|now|grown|years later)\b/i.test(`${name} ${description}`);
  const anyFlashback = [...byFirst.values()].some((c) => characterHomeEra(project, c.code) === "flashback");
  const datedToFlashback = anyFlashback && !wantsOlder && Boolean(flashbackYear && gapYears);
  const lines = [...byFirst.entries()].map(([first, character]) => {
    const home = characterHomeEra(project, character.code);
    const age = character.ageYears!;
    if (datedToFlashback) {
      const then = home === "flashback" ? age : age - gapYears!;
      return `${first}: about ${then} years old in ${flashbackYear}`;
    }
    const now = home === "flashback" && gapYears ? age + gapYears : age;
    return `${first}: about ${now} years old now, in the present day`;
  });
  const when = datedToFlashback
    ? ` The picture is from ${flashbackYear} or earlier; if earlier, everyone is younger by the same years, keeping the age gaps.`
    : "";
  return [`People shown: ${lines.join("; ")}. Each looks exactly that age.${when}`];
}

export function propStoryContext(project: ProjectFixture, prop: ProjectFixture["props"][number]): StoryContext {
  const era = eraOf(project, prop.sceneCodes ?? []);
  const text = `${prop.name} ${prop.description}`;
  const pictureOfPeople = /\b(photo|photograph|picture|portrait|selfie|snapshot)\b/i.test(text);
  const people = pictureOfPeople ? peopleLines(project, prop.name, prop.description) : [];
  const documentLike = /\b(statement|file|document|letter|form|report|certificate|photograph|photo|label|newspaper|note)\b/i.test(text);
  const lines = [
    placeLine(project),
    eraLine(project, era === "both" ? "both" : era),
    ...people,
    documentLike
      ? `Any readable text, date, number, crest or form must fit this story (${project.synopsis}): its names, places and dates, never another country's agencies or a year after the scene.`
      : "",
    /\b(in|inside) (the |a )?drawer\b/i.test(prop.description) ? "Where the description says where the object is kept, that is its place in the set, not part of the picture." : "",
  ].filter(Boolean);
  return { promptLines: lines, expected: lines.join(" "), era: era === "both" ? undefined : era };
}

export function locationStoryContext(project: ProjectFixture, location: ProjectFixture["locations"][number]): StoryContext {
  const era = eraOf(project, location.sceneCodes ?? []);
  const lines = [placeLine(project), eraLine(project, era)].filter(Boolean);
  return { promptLines: lines, expected: lines.join(" "), era: era === "both" ? undefined : era };
}

export function sceneStoryContext(project: ProjectFixture, scene: ProjectFixture["scenes"][number]): StoryContext {
  const era = sceneEra(scene);
  const lines = [placeLine(project), eraLine(project, era)].filter(Boolean);
  return { promptLines: lines, expected: lines.join(" "), era };
}
