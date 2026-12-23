import type { ProjectFixture } from "../schemas.ts";
import type { IndependentChecklistItem } from "./checklist-v2.ts";

function gap(id: string, description: string, source: string, reason: string, mustPass = true): IndependentChecklistItem {
  return {
    item: id,
    description,
    expected: "not checkable",
    source,
    mustPass,
    checkable: false,
    kind: "continuity",
    referenceAssetIds: [],
    unavailableReason: reason,
  };
}

/** location_v1 — environment layout and lighting (not shot composition). */
export function buildLocationSemanticItems(input: {
  location?: ProjectFixture["locations"][number];
  scene?: ProjectFixture["scenes"][number];
  locationIds: string[];
  sceneIds: string[];
}): IndependentChecklistItem[] {
  const { location, scene, locationIds, sceneIds } = input;
  return [
    location
      ? {
          item: "location_layout",
          description: "Architecture and layout match the location bible.",
          expected: location.layout.join(" "),
          source: `location ${location.code}`,
          mustPass: true,
          // The location design is the FIRST image of this place: the card text is the requirement.
          checkable: location.layout.join(" ").trim().length > 0,
          kind: "continuity" as const,
          referenceAssetIds: locationIds,
        }
      : gap("location_layout", "Correct location layout.", "location card", "No location card is on the project."),
    scene
      ? {
          item: "location_time_of_day_lighting",
          description: "Time of day and lighting direction match the scene specification.",
          expected: `${scene.timeOfDay}; light ${scene.lightDirection}`,
          source: `scene ${scene.code}`,
          mustPass: true,
          checkable: sceneIds.length > 0 && Boolean(scene.timeOfDay) && Boolean(scene.lightDirection),
          kind: "lighting" as const,
          referenceAssetIds: sceneIds,
          unavailableReason: sceneIds.length ? undefined : "No scene key reference attached for lighting.",
        }
      : gap("location_time_of_day_lighting", "Time of day and lighting.", "scene card", "No scene card applies.", false),
    scene || location
      ? {
          item: "location_palette_continuity",
          description: "Palette and continuity match the location and scene bible (minor natural variation acceptable).",
          expected: [scene?.colourTemperature, location?.palette?.join(", ")].filter(Boolean).join("; ") || "per location card",
          source: scene ? `scene ${scene.code}` : `location ${location!.code}`,
          // Required only when the card actually states a palette; no fact means nothing to fail.
          mustPass: Boolean(scene?.colourTemperature || location?.palette?.length),
          checkable: Boolean(scene?.colourTemperature || location?.palette?.length),
          kind: "lighting" as const,
          referenceAssetIds: sceneIds.length ? sceneIds : locationIds,
        }
      : gap("location_palette_continuity", "Palette continuity.", "scene/location card", "No palette facts recorded.", false),
  ];
}