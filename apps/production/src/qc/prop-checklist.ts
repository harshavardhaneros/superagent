import type { ProjectFixture } from "../schemas.ts";
import type { IndependentChecklistItem } from "./checklist-v2.ts";
import { meaningfulFacts } from "./entity-binding.ts";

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

/** prop_v1 semantic checklist. */
export function buildPropSemanticItems(input: {
  prop?: ProjectFixture["props"][number];
  propIds: string[];
  requireScaleCues: boolean;
}): IndependentChecklistItem[] {
  const { prop, propIds, requireScaleCues } = input;
  const scaleNote = prop?.scaleCue?.trim();
  return [
    prop
      ? {
          item: "prop_object_design",
          description: "The object matches the authoritative prop specification.",
          expected: `${prop.name}: ${prop.description}`,
          source: `prop ${prop.code}`,
          mustPass: true,
          checkable: !blankFact(prop.description),
          kind: "continuity" as const,
          referenceAssetIds: propIds,
        }
      : gap("prop_object_design", "Correct prop object and design.", "prop card", "No prop card is on the project."),
    prop
      ? {
          item: "prop_shape_material_colour",
          description: "Shape, material, colour, and continuity details match the prop card (minor rendering variation acceptable).",
          expected: meaningfulFacts([prop.colour, prop.material, ...prop.distinguishingDetails]).join("; ") || "Consistent with the prop description.",
          source: `prop ${prop.code}`,
          mustPass: true,
          checkable: true,
          kind: "continuity" as const,
          referenceAssetIds: propIds,
        }
      : gap("prop_shape_material_colour", "Shape and material match the card.", "prop card", "No prop card is on the project."),
    requireScaleCues && scaleNote
      ? {
          item: "prop_scale_cues",
          description: "Required scale cues from the task or prop bible are visible.",
          expected: scaleNote,
          source: `prop ${prop!.code}`,
          mustPass: true,
          checkable: true,
          kind: "composition" as const,
          referenceAssetIds: propIds,
        }
      : {
          item: "prop_scale_cues",
          description: "Scale cues required by this prop task.",
          expected: "No scale cue required for this image.",
          source: "prop task metadata",
          mustPass: false,
          checkable: false,
          kind: "composition" as const,
          referenceAssetIds: [],
          unavailableReason: "Scale is not required for this prop image; item is not applicable.",
        },
  ];
}