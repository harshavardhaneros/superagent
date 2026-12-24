import type { ProjectFixture } from "../schemas.ts";
import type { WorldHandoff } from "../../../../packages/contracts/src/world-handoff.ts";
import { readSourced } from "./world-handoff-io.ts";

function featureText(char: Record<string, unknown>, key: string, fallback = ""): string {
  const features = char.features as Record<string, unknown> | undefined;
  return readSourced(features?.[key])?.value ?? fallback;
}

/** Scene-specific states (masks, dressings, "face partially covered") are not identity facts. */
const SCENE_CONDITION = /\b(partially covered|covered by|oxygen mask|dressing|bandage|soaked|wet with|disappeared|found near)\b/i;

/**
 * Age in years. The hand-off sometimes omits `age_years` while the description says "early 40s";
 * never invent a default that contradicts the text (QC checks apparent age).
 */
export function inferAgeYears(char: Record<string, unknown>): number | undefined {
  if (typeof char.age_years === "number") return char.age_years;
  const texts = [readSourced(char.age)?.value, readSourced(char.description)?.value].filter(Boolean) as string[];
  for (const text of texts) {
    const exact = /(\d{1,2})\s*(?:-|\s)?(?:years?|yrs?)(?:\s*old)?/i.exec(text) ?? /\((\d{1,2})\)/.exec(text);
    if (exact) return Number(exact[1]);
    const decade = /\b(early|mid|late)?[-\s]?(\d)0s\b/i.exec(text);
    if (decade) {
      const base = Number(decade[2]) * 10;
      const offset = decade[1]?.toLowerCase() === "early" ? 2 : decade[1]?.toLowerCase() === "late" ? 8 : 5;
      return base + offset;
    }
  }
  return undefined;
}

/** Face text that is a writer Q&A ("SC011 – …: …") or a scene condition is cleaned or dropped. */
export function identityFaceText(raw: string): string {
  let text = raw.trim();
  const writerNote = /^SC\d{3}\s*[–-][^:]*:\s*(.*)$/s.exec(text);
  if (writerNote) text = (writerNote[1] ?? "").split(/(?<=\.)\s/)[0]!.trim();
  if (!text || SCENE_CONDITION.test(text)) return "natural face, fully visible";
  return text;
}

export function parseHeightCm(char: Record<string, unknown>): number | undefined {
  const h = featureText(char, "height");
  const cm = /(\d{2,3})\s*cm/i.exec(h);
  if (cm) return Number(cm[1]);
  const metres = /(\d\.\d{1,2})\s*m\b/i.exec(h);
  if (metres) return Math.round(Number(metres[1]) * 100);
  const feet = /(\d)\s*['′]\s*(\d{1,2})?/.exec(h);
  if (feet) return Math.round((Number(feet[1]) * 12 + Number(feet[2] ?? 0)) * 2.54);
  // Unknown height: leave it out rather than invent one (an 8-year-old was given 165 cm).
  return undefined;
}

/** A crowd card: no single age, and the age text describes a range or a mix. */
export function isGroupCard(char: Record<string, unknown>): boolean {
  if (typeof char.age_years === "number") return false;
  const age = readSourced(char.age)?.value ?? "";
  return /\b(all ages|mix|mixed|from .+ to|adults|children|between \d+ and \d+)\b/i.test(age);
}

/** Gender noun from the card: voice brief first ("sounds like a man…", "flat, female"), then the description. */
export function genderNoun(char: Record<string, unknown>, ageYears: number, parent?: Record<string, unknown>): string {
  const voice = (char.voice ?? {}) as Record<string, unknown>;
  const text = [readSourced(voice.age_sound)?.value, readSourced(voice.timbre)?.value, readSourced(char.description)?.value]
    .filter(Boolean).join(" ").toLowerCase();
  const female = /\b(woman|female|girl|she|her|mother|wife|daughter|sister|matriarch|widow|lady|actress)\b/.test(text);
  const male = /\b(man|male|boy|he|his|father|husband|son|brother|inspector|policeman|gentleman)\b/.test(text);
  const sex = female && !male ? "f" : male && !female ? "m" : parent ? genderNoun(parent, 30).startsWith("wo") ? "f" : genderNoun(parent, 30) === "man" ? "m" : "" : "";
  if (!sex) return "person";
  if (ageYears < 13) return sex === "f" ? "girl" : "boy";
  if (ageYears < 18) return sex === "f" ? "teenage girl" : "teenage boy";
  return sex === "f" ? "woman" : "man";
}

/** "accessories: brass whistle on a red cord around her neck, never removed" in the description's quoted notes. */
export function signatureAccessories(char: Record<string, unknown>): Array<{ description: string; ownSide: "left" | "right" | "center" | "unspecified" }> {
  const description = char.description as { note?: string } | undefined;
  const note = typeof description?.note === "string" ? description.note : "";
  const items = [...note.matchAll(/accessor[a-z]*:\s*([^”"]+)/gi)].map((m) => m[1]!.trim().replace(/[.;,]\s*$/, ""));
  return [...new Set(items)].map((item) => {
    const side = /own\s+(left|right)/i.exec(item)?.[1]?.toLowerCase();
    return {
      description: item.replace(/\s*\((?:the one|same as)[^)]*\)/i, "").replace(/\bown\s+(LEFT|RIGHT)\b/g, (_m, s: string) => `own ${s.toLowerCase()}`),
      ownSide: (side ?? (/\b(neck|chest|head|waist)\b/i.test(item) ? "center" : "unspecified")) as "left" | "right" | "center" | "unspecified",
    };
  });
}

/** The eyes field sometimes repeats the whole face line; keep only the eye phrase then. */
export function eyesOnly(eyes: string, face: string): string {
  if (eyes.trim() !== face.trim()) return eyes;
  return /[^,;]*\beyes\b[^,;]*/i.exec(eyes)?.[0]?.trim() ?? "natural dark eyes";
}

/** Words that make a description segment a scene state or a use, not the object's look. */
const PROP_STATE = /\b(SC\d{3}|scene \d+|last shot|first shot|flashback|onward|from now|from then|before that|swinging|torn|gone|cracks?|cracked|still burning|as (?:she|he|they) runs?|in [A-Z][a-z]+'s (?:own )?(?:left |right )?hand)\b/i;

function words(text: string): Set<string> {
  return new Set(text.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !["the", "and", "with", "its", "one", "a"].includes(w)));
}

/** Split a merged prop description into its look (deduplicated) and its scene states. */
export function splitPropDescription(text: string): { look: string; states: string[] } {
  const parts = text.split(/;\s*/).map((part) => part.trim()).filter(Boolean);
  const states = parts.filter((part) => PROP_STATE.test(part));
  const look: string[] = [];
  for (const part of parts.filter((p) => !PROP_STATE.test(p))) {
    const mine = words(part);
    const covered = (other: string) => { const theirs = words(other); return [...mine].filter((w) => theirs.has(w)).length >= Math.max(2, mine.size * 0.7); };
    const index = look.findIndex(covered);
    if (index === -1) look.push(part);
    else if (part.length > look[index]!.length) look[index] = part;
  }
  return { look: look.join("; ") || text, states };
}

type HandoffMark = { what?: string; where?: string; own_side?: string; from_scene?: string | null; until_scene?: string | null };

/** Hand-off marks: permanent ones go on every identity image; scene-bound ones only into that scene's frames. */
export function marksFromHandoff(char: Record<string, unknown>) {
  const rows = (Array.isArray(char.marks) ? char.marks : []) as HandoffMark[];
  const toMark = (row: HandoffMark) => ({
    description: String(row.what ?? "mark"),
    ownSide: (["left", "right", "center"].includes(String(row.own_side)) ? row.own_side : "unspecified") as "left" | "right" | "center" | "unspecified",
    placement: String(row.where ?? "body"),
    ...(row.from_scene ? { fromScene: row.from_scene } : {}),
    ...(row.until_scene ? { untilScene: row.until_scene } : {}),
  });
  const valid = rows.filter((row) => row.what && row.what.trim().length >= 3);
  return {
    marks: valid.filter((row) => !row.from_scene && !row.until_scene).map(toMark),
    sceneMarks: valid.filter((row) => row.from_scene || row.until_scene).map(toMark),
  };
}

function characterFromHandoff(char: Record<string, unknown>, all: Record<string, unknown>[] = []): ProjectFixture["characters"][number] {
  const code = String(char.code);
  const name = String(char.name ?? code);
  const rawDesc = readSourced(char.description)?.value ?? name;
  const group = isGroupCard(char);
  const ageYears = group ? 30 : inferAgeYears(char) ?? 30;
  const build = featureText(char, "build", "average build");
  const hair = featureText(char, "hair", "natural hair");
  // A description that is only a name or a scene condition gives the generator nothing physical.
  const thin = rawDesc.trim().split(/\s+/).length < 4 || SCENE_CONDITION.test(rawDesc);
  const desc = group
    ? `${name}: a group. Ages: ${readSourced(char.age)?.value ?? "mixed"}. ${build}; ${hair}.`
    : thin ? `${name}, about ${ageYears} years old; ${build}; ${hair}.` : rawDesc;
  const { marks, sceneMarks } = marksFromHandoff(char);
  const heightCm = parseHeightCm(char);
  const parent = typeof char.variant_of === "string" ? all.find((row) => row.code === char.variant_of) : undefined;
  // rev57 cards carry gender in the description text; Module 1 rev15 cards only in the voice brief.
  const presentation = desc.split(".")[0]?.slice(0, 80) || name;
  const noun = group ? "person" : genderNoun(char, ageYears, parent);
  const faceRaw = featureText(char, "face", "natural face");
  const accessories = signatureAccessories(char);
  return {
    code,
    name,
    ageYears,
    ...(heightCm && !group ? { heightCm } : {}),
    presentation,
    skinTone: featureText(char, "skin", "natural skin"),
    faceShape: identityFaceText(featureText(char, "face", "natural face")),
    eyes: eyesOnly(featureText(char, "eyes", "dark eyes"), faceRaw),
    hair,
    build,
    marks,
    ...(sceneMarks.length ? { sceneMarks } : {}),
    ...(accessories.length ? { signatureAccessories: accessories } : {}),
    ...(noun !== "person" ? { gender: noun as "woman" } : {}),
    appearance: desc,
    ...(char.appears === "unseen" ? { appears: "unseen" as const } : {}),
    ...(group ? { group: true } : {}),
    ...(typeof char.variant_of === "string" && char.variant_of ? { variantOf: char.variant_of } : {}),
  };
}

/** Project facts that the world JSON does not carry: from the script's title page, or a project's meta file. */
export interface ProjectMeta {
  title?: string;
  genre?: string;
  tone?: string;
  synopsis?: string;
  setting?: string;
  period?: string;
  /** Script "Content Limits": things no image may show. */
  contentLimits?: string[];
}

/** Fountain title page ("Key: value" lines before the first blank line). Boneyard comments are ignored. */
export function parseFountainTitlePage(script: string): ProjectMeta {
  const head = script.replace(/\/\*[\s\S]*?\*\//g, "").split(/\r?\n\s*\r?\n/)[0] ?? "";
  const fields = new Map<string, string>();
  for (const line of head.split(/\r?\n/)) {
    const m = /^([A-Za-z][A-Za-z ]{1,40}):\s*(.+)$/.exec(line.trim());
    if (m) fields.set(m[1]!.trim().toLowerCase(), m[2]!.trim());
  }
  const era = fields.get("era and setting");
  const limits = fields.get("content limits");
  // "Present day, 2026, a small hill railway station in India": the era goes to period, the place to setting,
  // so a flashback picture is not told "present day" by its setting line.
  const split = era ? /^((?:present[- ]day|(?:19|20)\d{2}s?)(?:,\s*(?:19|20)\d{2})?),\s*(.+)$/i.exec(era) : null;
  return {
    title: fields.get("title"),
    genre: fields.get("genre"),
    tone: fields.get("tone"),
    setting: split ? split[2] : era,
    period: split ? split[1] : era,
    // Stored as things to leave out ("Do not include …"): "no smoking" -> "smoking", "nobody is hit by the train" -> "anyone hit by the train".
    contentLimits: limits
      ? limits.split(/,\s*/).map((item) => item.trim().replace(/^no\s+/i, "").replace(/^nobody\s+(?:is\s+)?/i, "anyone ")).filter(Boolean)
      : undefined,
  };
}

export function handoffToProjectFixture(handoff: WorldHandoff, sourcePath: string, meta: ProjectMeta = {}, sceneIntExt: Record<string, string> = {}, sceneHeadings: Record<string, string> = {}): ProjectFixture {
  const w = handoff.world;
  const style = w.style as Record<string, unknown>;
  // "Naturalistic; Present day, 2026": the era belongs to period, not to every picture's style line.
  const look = (readSourced(style.look)?.value ?? "Cinematic naturalistic drama").replace(/;\s*present[- ]day\b.*$/i, "");
  const palette = readSourced(style.palette)?.value;
  const aspect = readSourced(style.aspect_ratio)?.value ?? "2.39:1";
  const portraitAspect = aspect.includes("2.39") ? "3:4" as const : "3:4";
  const sceneAspect = aspect.includes("2.39") ? "16:9" as const : "16:9";

  const characters = (w.characters as Record<string, unknown>[]).map((char, _i, all) => characterFromHandoff(char, all));

  const costumes: ProjectFixture["costumes"] = [];
  for (const char of w.characters as Record<string, unknown>[]) {
    const characterCode = String(char.code);
    for (const lookRow of (char.looks as Record<string, unknown>[]) ?? []) {
      const lookCode = String(lookRow.look_code);
      const costumeText = readSourced(lookRow.costume)?.value ?? lookCode;
      const hm = readSourced(lookRow.hair_makeup)?.value;
      const days = (lookRow.story_days as number[] | undefined) ?? [1];
      const era = String(lookRow.era ?? "PRESENT");
      costumes.push({
        code: lookCode,
        characterCode,
        storyDay: `${era}:look:${lookCode}:days${days.join("-")}`,
        garments: [costumeText],
        footwear: "As described in costume line",
        hairMakeup: hm,
        sceneCodes: (lookRow.scenes as string[] | undefined) ?? [],
        continuityNotes: `Era ${era}. Source from world-handoff look ${lookCode}.`,
        // What the card says this person always wears (a whistle never removed, a watch on the own-left wrist).
        accessories: [...(characters.find((row) => row.code === characterCode)?.signatureAccessories ?? [])],
      });
    }
  }

  const props: ProjectFixture["props"] = (w.props as Record<string, unknown>[]).map((p) => {
    const merged = readSourced(p.description)?.value ?? String(p.name ?? p.code);
    // Module 1 merges the look, its scene states and its uses into one line; the prop picture needs the look only.
    const { look: desc, states } = splitPropDescription(merged);
    return {
      code: String(p.code),
      name: String(p.name ?? p.code),
      description: desc,
      ...(states.length ? { sceneStates: states } : {}),
      material: "As described in world bible",
      colour: "As described in world bible",
      scaleCue: "Screen-plausible scale",
      distinguishingDetails: [desc.slice(0, 120)],
      sceneCodes: (p.scenes as string[] | undefined) ?? [],
      continuityNotes: `From ${handoff.project} world hand-off.`,
    };
  });

  const locations: ProjectFixture["locations"] = (w.locations as Record<string, unknown>[]).map((loc) => {
    const desc = readSourced(loc.description)?.value ?? String(loc.name ?? loc.code);
    const fp = loc.floor_plan as Record<string, unknown> | undefined;
    const size = readSourced(fp?.size)?.value;
    const features = (fp?.features as Record<string, unknown>[] | undefined) ?? [];
    const layout = [
      ...(size ? [size] : []),
      ...features.map((f) => `${readSourced(f.what)?.value ?? f.what}: ${readSourced(f.where)?.value ?? (typeof f.where === "string" ? f.where : "")}`.trim().replace(/:$/, "")),
    ].filter(Boolean);
    const lightingRows = (loc.lighting as Record<string, unknown>[] | undefined) ?? [];
    const lighting = lightingRows
      .map((row) => {
        const key = readSourced(row.key)?.value;
        const era = row.era ? `${row.era} ` : "";
        const tod = row.time_of_day ? `${row.time_of_day}: ` : "";
        return key ? `${era}${tod}${key}` : "";
      })
      .filter(Boolean)
      .join(" ");
    return {
      code: String(loc.code),
      name: String(loc.name ?? loc.code),
      description: desc,
      layout: layout.length ? layout : [desc],
      architecture: ["As described in hand-off floor plan"],
      lightingCharacteristics: lighting || desc,
      ...(["INT", "EXT", "INT/EXT"].includes(String(loc.int_ext)) ? { intExt: String(loc.int_ext) as "INT" | "EXT" | "INT/EXT" } : {}),
      sceneCodes: (loc.scenes as string[] | undefined) ?? [],
    };
  });

  const rawLocations = w.locations as Record<string, unknown>[];
  /** The location's lighting row for this scene's era and time of day: the bible's light for the scene. */
  const lightingRowFor = (locationCode: string, era: string, timeOfDay: string) => {
    const rows = ((rawLocations.find((l) => l.code === locationCode)?.lighting as Record<string, unknown>[] | undefined) ?? []);
    const norm = (value: unknown) => String(value ?? "").trim().toLowerCase();
    return rows.find((r) => norm(r.era) === norm(era) && norm(r.time_of_day) === norm(timeOfDay))
      ?? rows.find((r) => norm(r.time_of_day) === norm(timeOfDay))
      ?? rows.find((r) => norm(r.era) === norm(era));
  };

  const scenes: ProjectFixture["scenes"] = handoff.scenes.map((scene) => {
    const loc = locations.find((l) => l.code === scene.location_code);
    const onScreenCast = scene.cast.filter((c) => c.on_screen && c.look_code);
    const row = lightingRowFor(scene.location_code, scene.era, scene.time_of_day);
    const key = readSourced(row?.key)?.value;
    const practicals = readSourced(row?.practicals)?.value;
    const colour = readSourced(row?.colour)?.value;
    const rowText = [key, practicals, colour, readSourced(row?.key)?.basis, readSourced(row?.colour)?.basis].filter(Boolean).join(" ");
    const intExt = String(rawLocations.find((l) => l.code === scene.location_code)?.int_ext ?? "");
    // The scene heading wins: an INT/EXT location takes the setting the lighting row names for this scene.
    const headingInt = new RegExp(`${scene.scene_code}[^.]*\\bINT\\.?\\s`, "i").test(rowText) || /\bINT\.\s/.test(rowText) || /\binterior\b/i.test(rowText);
    const headingExt = new RegExp(`${scene.scene_code}[^.]*\\bEXT\\.?\\s`, "i").test(rowText) || /\bEXT\.\s/.test(rowText);
    const heading = sceneIntExt[scene.scene_code];
    const setting: "interior" | "exterior" | undefined = heading === "INT" ? "interior"
      : heading === "EXT" ? "exterior"
      : intExt === "INT" ? "interior"
      : intExt === "EXT" ? "exterior"
      : headingInt && !headingExt ? "interior"
      : headingExt && !headingInt ? "exterior"
      : undefined;
    const rainy = /\brain(y|ing)?\b/i.test(rowText);
    // "… - INTERCUT WITH RAILWAY TRACK": the other location, by name.
    const intercutName = /INTERCUT WITH\s+(.+?)\s*$/i.exec(sceneHeadings[scene.scene_code] ?? "")?.[1]?.toLowerCase();
    const intercut = intercutName
      ? rawLocations.filter((loc) => String(loc.name ?? "").toLowerCase() === intercutName && loc.code !== scene.location_code).map((loc) => String(loc.code))
      : [];
    return {
      code: scene.scene_code,
      purpose: `Scene key ${scene.scene_code} (${scene.era}, ${scene.time_of_day})`,
      locationCode: scene.location_code,
      ...(intercut.length ? { intercutLocationCodes: intercut } : {}),
      characterCodes: onScreenCast.map((c) => c.code),
      costumeCodes: onScreenCast.map((c) => c.look_code!).filter(Boolean),
      propCodes: scene.props,
      timeOfDay: scene.time_of_day,
      weather: rainy ? "rain outside" : "not specified",
      ...(setting ? { setting } : {}),
      practicalLights: practicals ? [practicals] : ["Practical-motivated lighting per location hand-off"],
      lightDirection: key ?? "Motivated natural",
      colourTemperature: colour ?? (scene.era === "FLASHBACK_1" ? "Warmer flashback grade" : "Cool present grade"),
      atmosphere: String(loc?.description ?? "").slice(0, 80) || scene.time_of_day,
      continuityNotes: `Era ${scene.era}. Continuity rows in hand-off.`,
    };
  });

  const shots: ProjectFixture["shots"] = handoff.scenes.map((scene) => {
    const onScreenCast = scene.cast.filter((c) => c.on_screen && c.look_code);
    return {
      code: `SHOT_${scene.scene_code}`,
      sceneCode: scene.scene_code,
      // Placeholder only: the real shot list is Rishi's step 6. A placeholder never asks for a storyboard frame.
      needsImage: false,
      shotSize: "wide",
      cameraAngle: "eye level",
      lens: "35mm environmental",
      composition: `Scene key for ${scene.scene_code}`,
      eyeline: "natural",
      screenPosition: "balanced",
      action: `Establish ${scene.scene_code} with correct cast, looks, props and ${scene.era} lighting.`,
      characterCodes: onScreenCast.map((c) => c.code),
      costumeCodes: onScreenCast.map((c) => c.look_code!),
      propCodes: scene.props,
      locationCode: scene.location_code,
    };
  });

  // A look that says it wears "the same garments as <OTHER> when dry" names the garments the other look
  // must show (wet). Without this the other look keeps only "soaked clothes" and is drawn in different
  // clothes, breaking continuity between the scenes the two looks share a night in.
  for (const source of costumes) {
    const text = source.garments.join(" ");
    const match = /same garments as ([A-Z][A-Z0-9_]*)/.exec(text);
    if (!match) continue;
    const target = costumes.find((c) => c.characterCode === source.characterCode && c.code !== source.code && (c.code === match[1] || c.code.endsWith(`_${match[1]}`)));
    if (!target) continue;
    const base = text.split(";")[0].trim();
    target.garments = [`${base}, the same garments as ${source.code}, ${target.garments.join(", ")}`];
    target.continuityNotes = `${target.continuityNotes ?? ""} Same garments as ${source.code}, wet.`.trim();
  }

  return {
    projectId: handoff.project.replace(/-/g, "_").toUpperCase() === handoff.project
      ? handoff.project
      : handoff.project,
    title: meta.title ?? handoff.project.replace(/_/g, " "),
    fictional: true,
    genre: meta.genre ?? "drama",
    // The cast facts the bible scatters over description values and bases (roles, relations, dates):
    // documents and photographs in the story must agree with them (audit 2026-12-22: a witness statement
    // named the missing brother "Rahul Sharma, 24").
    synopsis: [
      meta.synopsis ?? `${[meta.title, meta.genre, meta.tone ? `Tone: ${meta.tone}` : "", meta.setting].filter(Boolean).join(". ")}.`,
      `Cast: ${(w.characters as Record<string, unknown>[])
        .filter((c) => !c.variant_of && c.appears !== "unseen")
        .map((c) => {
          const d = readSourced(c.description);
          // Basis first: it carries roles and relations ("Ananya's mother", "crime journalist").
          const facts = [d?.basis?.slice(0, 120), d?.value?.slice(0, 90)].filter(Boolean).join("; ").replace(/\s+/g, " ");
          return `${String(c.name ?? c.code)}${c.age_years ? ` (${c.age_years})` : ""}: ${facts}`;
        })
        .join(" | ")}.`,
    ].filter(Boolean).join(" "),
    setting: meta.setting ?? (/Era and Setting:\s*([^”"]+)/.exec(String(readSourced(style.look)?.basis ?? ""))?.[1]?.trim() || "as the script describes"),
    period: (() => {
      const flash = ((w.eras as Record<string, unknown>[] | undefined) ?? []).find((e) => e.kind === "flashback");
      const gap = /(\d{1,2})\s+years?/i.exec(String(flash?.when ?? ""))?.[1];
      const base = meta.period ?? "present day";
      // Keep the flashback's distance in the period text so props and photos are dated to the right year.
      return gap && !/flashback/i.test(base) ? `${base}; flashback ${gap} years earlier` : base;
    })(),
    filmStyle: {
      vocabulary: look,
      forbid: ["watermark", "logo", "fantasy styling", ...(meta.contentLimits ?? [])],
      palette: palette ? palette.split(",").map((s) => s.trim()).filter(Boolean) : undefined,
      portraitAspectRatio: portraitAspect,
      sceneAspectRatio: sceneAspect,
      rules: ["Natural skin texture.", "Motivated practical lighting only."],
    },
    lookDevApprovalGate: "g1_only",
    characters,
    costumes,
    props,
    locations,
    scenes,
    shots,
    keyframes: [],
    worldHandoffBinding: {
      handoffId: handoff.handoff_id,
      bibleRev: handoff.bible_rev,
      sha256: handoff.sha256,
      sourcePath,
      handedOffAt: handoff.handed_off_at,
      toConfirmAtG1Count: handoff.to_confirm_at_g1.length,
    },
  };
}