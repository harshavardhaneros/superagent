import type { ProjectFixture } from "../schemas.ts";
import type { IndependentChecklistItem } from "./checklist-v2.ts";
import { splitCostumeGarments } from "./entity-binding.ts";

function blankFact(value: string | undefined): boolean {
  return !value || /^\s*(tbd|todo|unknown|n\/a|not specified)\s*$/i.test(value);
}

function gap(id: string, description: string, source: string, reason: string): IndependentChecklistItem {
  return {
    item: id,
    description,
    expected: "not checkable",
    source,
    mustPass: true,
    checkable: false,
    kind: "continuity",
    referenceAssetIds: [],
    unavailableReason: reason,
  };
}

/** costume_v1 semantic checklist. */
export function buildCostumeSemanticItems(input: {
  character?: ProjectFixture["characters"][number];
  costume?: ProjectFixture["costumes"][number];
  identityIds: string[];
  costumeIds: string[];
}): IndependentChecklistItem[] {
  const { character, costume, identityIds, costumeIds } = input;
  const garments = costume ? splitCostumeGarments(costume.garments) : { base: [], sceneVariants: [] };
  const variantNote = garments.sceneVariants.length
    ? ` Scene-specific variants are NOT required in this reference: ${garments.sceneVariants.join("; ")}.`
    : "";
  return [
    costume
      ? {
          item: "costume_story_day",
          description: "Garments match the assigned story-day costume specification.",
          expected: `${costume.code} for ${costume.storyDay}: ${garments.base.join(", ")}.${variantNote}`,
          source: `costume ${costume.code}`,
          mustPass: true,
          checkable: !blankFact(garments.base.join(" ")),
          kind: "continuity" as const,
          referenceAssetIds: costumeIds,
        }
      : gap("costume_story_day", "Story-day costume matches the bible.", "costume card", "No costume card is on the project."),
    costume
      ? {
          item: "costume_fabric_colour_garments",
          description: "Fabric, colour, and garment details match the costume card (minor wrinkles or folds are acceptable).",
          expected: `${garments.base.join("; ")}${variantNote}`,
          source: `costume ${costume.code}`,
          mustPass: true,
          checkable: true,
          kind: "continuity" as const,
          referenceAssetIds: costumeIds,
        }
      : gap("costume_fabric_colour_garments", "Fabric and colour match the card.", "costume card", "No costume card is on the project."),
    character
      ? {
          item: "costume_character_identity",
          description: "The correct character wears the costume with consistent identity and proportions.",
          expected: character.code,
          source: `character ${character.code}`,
          mustPass: true,
          checkable: identityIds.length > 0,
          kind: "identity" as const,
          referenceAssetIds: identityIds,
          unavailableReason: identityIds.length ? undefined : "No current approved identity reference is attached.",
        }
      : gap("costume_character_identity", "Costume is on the correct character.", "character card", "Character card missing."),
  ];
}