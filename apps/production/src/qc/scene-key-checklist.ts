import type { ProjectFixture } from "../schemas.ts";
import type { IndependentChecklistItem } from "./checklist-v2.ts";

function blankFact(value: string | undefined): boolean {
  return !value || /^\s*(tbd|todo|unknown|n\/a|not specified)\s*$/i.test(value);
}

/** scene_key_v1 — scene continuity frame (characters/props only when shot requires them). */
export function buildSceneKeySemanticItems(input: {
  location?: ProjectFixture["locations"][number];
  scene?: ProjectFixture["scenes"][number];
  shot?: ProjectFixture["shots"][number];
  locationIds: string[];
  sceneIds: string[];
  identityIds: string[];
  propIds: string[];
}): IndependentChecklistItem[] {
  const { location, scene, shot, locationIds, sceneIds, identityIds, propIds } = input;
  // A scene key is the room, the light and the palette at that time of day: the recipe says
  // "Nobody is present." Cast and props are required only when a shot explicitly asks for them —
  // never inferred from the scene card (that would fail every correct, empty scene key).
  const characterCodes = shot?.characterCodes ?? [];
  const propCodes = shot?.propCodes ?? [];
  const environmentOnly = !shot;
  const needsCharacters = characterCodes.length > 0;
  const needsProps = propCodes.length > 0;
  return [
    {
      item: "scene_key_location",
      description: "The frame depicts the correct scene location.",
      expected: location ? location.code : "per scene card",
      source: location ? `location ${location.code}` : "location card",
      mustPass: true,
      checkable: Boolean(location),
      kind: "continuity" as const,
      referenceAssetIds: locationIds,
    },
    {
      item: "scene_key_time_lighting",
      description: "Time of day and lighting match the scene.",
      expected: scene
        ? [
            scene.setting && location?.intExt === "INT/EXT" ? `${scene.setting === "interior" ? "Interior: inside" : "Exterior: outside"} ${location.name}, not the ${scene.setting === "interior" ? "outside" : "inside"}.` : "",
            `${scene.timeOfDay}. Key: ${scene.lightDirection}`,
            scene.practicalLights.length ? `Practicals: ${scene.practicalLights.join("; ")}` : "",
            scene.weather && !/not specified|where script implies|period weather/i.test(scene.weather) ? `Weather: ${scene.weather}` : "",
          ].filter(Boolean).join(" ")
        : "not checkable",
      source: scene ? `scene ${scene.code}` : "scene card",
      mustPass: true,
      checkable: Boolean(scene && !blankFact(scene.timeOfDay)),
      kind: "lighting" as const,
      referenceAssetIds: sceneIds,
    },
    {
      item: "scene_key_palette",
      description: "Scene-specific palette matches the bible.",
      expected: scene?.colourTemperature ?? location?.palette?.join(", ") ?? "not checkable",
      source: scene ? `scene ${scene.code}` : "location card",
      mustPass: true,
      // A scene key cannot reference itself: judge against the scene card's colour temperature text.
      checkable: Boolean(scene?.colourTemperature || location?.palette?.length),
      kind: "lighting" as const,
      referenceAssetIds: sceneIds,
    },
    {
      item: "scene_key_character_presence",
      description: "Required characters appear with continuity when the shot requires them.",
      expected: needsCharacters ? characterCodes.join(", ") : "No character presence required for this scene key.",
      source: shot ? `shot ${shot.code}` : "scene task",
      mustPass: needsCharacters,
      checkable: needsCharacters && identityIds.length > 0,
      kind: "identity" as const,
      referenceAssetIds: identityIds,
      unavailableReason: needsCharacters && !identityIds.length ? "No approved character references attached." : needsCharacters ? undefined : "Environment-only scene key; character rules not applicable.",
    },
    {
      item: "scene_key_prop_presence",
      description: "Required props appear when the shot requires them.",
      expected: needsProps ? propCodes.join(", ") : "No prop presence required.",
      source: shot ? `shot ${shot.code}` : "scene task",
      mustPass: needsProps,
      checkable: needsProps && propIds.length > 0,
      kind: "continuity" as const,
      referenceAssetIds: propIds,
      unavailableReason: needsProps && !propIds.length ? "No approved prop references attached." : needsProps ? undefined : "Props not required on this scene key.",
    },
    ...(environmentOnly
      ? [{
          item: "scene_key_no_people",
          description: "The scene key shows the empty set: nobody is present.",
          expected: "No person, figure, or silhouette anywhere in the frame.",
          source: scene ? `scene ${scene.code}` : "scene card",
          mustPass: true,
          checkable: true,
          kind: "composition" as const,
          referenceAssetIds: [] as string[],
        }]
      : []),
    {
      item: "scene_key_composition",
      description: "Composition and framing match the scene-key task.",
      expected: shot?.composition ?? shot?.shotSize
        ?? (location && scene?.setting === "interior" && location.intExt === "INT/EXT"
          ? `An interior room of ${location.name} whose architecture, materials and period match the attached design of the building; it must not show the outside of the building.`
          : location
          ? locationIds.length
            ? `Same set and viewpoint as the approved ${location.code} location design (attached): ${location.layout.join(" ").slice(0, 200)}`
            // No approved location image attached: judge the set against the layout text, not a missing picture.
            : `A wide establishing view of ${location.code} whose set matches this layout: ${location.layout.join(" ").slice(0, 240)}`
          : "Establishing composition per scene card"),
      source: shot ? `shot ${shot.code}` : location ? `location ${location.code}` : "scene card",
      mustPass: true,
      checkable: Boolean(shot?.composition || shot?.shotSize || location),
      kind: "composition" as const,
      referenceAssetIds: shot ? sceneIds : locationIds,
    },
  ];
}