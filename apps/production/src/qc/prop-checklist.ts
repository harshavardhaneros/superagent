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
    // The picture is a reference of ONE object. The fallen-tree prop passed as a miniature diorama with a station,
    // a bench and a real station's name board; the margin/corner pixel checks cannot see that.
    ...(prop ? [{
      item: "prop_only_the_object",
      description: prop.staging === "set_piece"
        ? "A real, full-size object photographed in its place: not a model, miniature, toy or diorama on a base. Nothing is added that the card does not name: no buildings, signs, boards, place names, people or lettering, and no watermark."
        : "Only this one object on a plain surface and backdrop: no scenery, building, sign, board, place name, furniture, person, other object, miniature diorama or lettering the card does not name, and no watermark.",
      expected: prop.staging === "set_piece"
        ? `${prop.name}, full size${prop.home ? `, where it belongs (${prop.home.replace(/^[A-Z][A-Z0-9_]+:\s*/, "")})` : ""}, with nothing added.`
        : `${prop.name} alone on a plain surface.`,
      source: `prop ${prop.code}`,
      mustPass: true,
      checkable: true,
      kind: "composition" as const,
      referenceAssetIds: [],
    }] : []),
  ];
}