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

function parseHeightCm(char: Record<string, unknown>): number {
  const fromYears = inferAgeYears(char) ?? 30;
  const h = featureText(char, "height");
  const m = /(\d{2,3})\s*cm/i.exec(h);
  if (m) return Number(m[1]);
  return fromYears >= 30 ? 170 : 165;
}

function characterFromHandoff(char: Record<string, unknown>): ProjectFixture["characters"][number] {
  const code = String(char.code);
  const name = String(char.name ?? code);
  const rawDesc = readSourced(char.description)?.value ?? name;
  const ageYears = inferAgeYears(char) ?? 30;
  const build = featureText(char, "build", "average build");
  const hair = featureText(char, "hair", "natural hair");
  // A description that is only a name or a scene condition gives the generator nothing physical.
  const thin = rawDesc.trim().split(/\s+/).length < 4 || SCENE_CONDITION.test(rawDesc);
  const desc = thin ? `${name}, about ${ageYears} years old; ${build}; ${hair}.` : rawDesc;
  return {
    code,
    name,
    ageYears,
    heightCm: parseHeightCm(char),
    presentation: desc.split(".")[0]?.slice(0, 80) || name,
    skinTone: featureText(char, "skin", "natural skin"),
    faceShape: identityFaceText(featureText(char, "face", "natural face")),
    eyes: featureText(char, "eyes", "dark eyes"),
    hair,
    build,
    marks: [],
    appearance: desc,
  };
}

export function handoffToProjectFixture(handoff: WorldHandoff, sourcePath: string): ProjectFixture {
  const w = handoff.world;
  const style = w.style as Record<string, unknown>;
  const look = readSourced(style.look)?.value ?? "Cinematic naturalistic drama";
  const palette = readSourced(style.palette)?.value;
  const aspect = readSourced(style.aspect_ratio)?.value ?? "2.39:1";
  const portraitAspect = aspect.includes("2.39") ? "3:4" as const : "3:4";
  const sceneAspect = aspect.includes("2.39") ? "16:9" as const : "16:9";

  const characters = (w.characters as Record<string, unknown>[]).map(characterFromHandoff);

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
        accessories: [],
      });
    }
  }

  const props: ProjectFixture["props"] = (w.props as Record<string, unknown>[]).map((p) => {
    const desc = readSourced(p.description)?.value ?? String(p.name ?? p.code);
    return {
      code: String(p.code),
      name: String(p.name ?? p.code),
      description: desc,
      material: "As described in world bible",
      colour: "As described in world bible",
      scaleCue: "Screen-plausible scale",
      distinguishingDetails: [desc.slice(0, 120)],
      sceneCodes: (p.scenes as string[] | undefined) ?? [],
      continuityNotes: "From PRJ_1147_CALL world hand-off.",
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
    const setting: "interior" | "exterior" | undefined = intExt === "INT" ? "interior"
      : intExt === "EXT" ? "exterior"
      : headingInt && !headingExt ? "interior"
      : headingExt && !headingInt ? "exterior"
      : undefined;
    const rainy = /\brain(y|ing)?\b/i.test(rowText);
    return {
      code: scene.scene_code,
      purpose: `Scene key ${scene.scene_code} (${scene.era}, ${scene.time_of_day})`,
      locationCode: scene.location_code,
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
    title: handoff.project.replace(/_/g, " "),
    fictional: true,
    genre: "psychological drama-thriller",
    // The cast facts the bible scatters over description values and bases (roles, relations, dates):
    // documents and photographs in the story must agree with them (audit 2026-12-22: a witness statement
    // named the missing brother "Rahul Sharma, 24").
    synopsis: [
      "A Mumbai journalist traces her missing brother through rain-soaked nights, family secrets, and a 2011 flashback timeline.",
      `Cast: ${(w.characters as Record<string, unknown>[])
        .filter((c) => !c.variant_of)
        .map((c) => {
          const d = readSourced(c.description);
          // Basis first: it carries roles and relations ("Ananya's mother", "crime journalist").
          const facts = [d?.basis?.slice(0, 120), d?.value?.slice(0, 90)].filter(Boolean).join("; ").replace(/\s+/g, " ");
          return `${String(c.name ?? c.code)}${c.age_years ? ` (${c.age_years})` : ""}: ${facts}`;
        })
        .join(" | ")}.`,
    ].join(" "),
    setting: "Mumbai and ancestral locations",
    period: (() => {
      const when = String(((w.eras as Record<string, unknown>[] | undefined) ?? []).find((e) => e.kind === "flashback")?.when ?? "");
      const gap = /(\d{1,2})\s+years?\s+ago/i.exec(when)?.[1];
      return gap ? `present day with 2011 flashbacks (${gap} years earlier)` : "present day with 2011 flashbacks";
    })(),
    filmStyle: {
      vocabulary: look,
      forbid: ["watermark", "logo", "fantasy styling"],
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