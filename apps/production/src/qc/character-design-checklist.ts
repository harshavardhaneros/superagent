import type { ProjectFixture } from "../schemas.ts";
import type { IndependentChecklistItem } from "./checklist-v2.ts";

/** Legacy version id on historical gallery submissions. */
export const CHARACTER_DESIGN_QC_CHECKLIST_VERSION_LEGACY = "character_design_v1";

/** Simplified character design semantic QC (expression-style). */
export const CHARACTER_DESIGN_QC_CHECKLIST_VERSION = "character_design_v2_simple";

/** Full 25-image Opus re-QC design checklist (traits + consistency only). */
export const CHARACTER_DESIGN_OPUS_REQC_VERSION = "character_design_opus_reqc_v1";

function item(
  partial: Pick<IndependentChecklistItem, "item" | "description" | "expected" | "source" | "mustPass" | "kind"> & {
    referenceAssetIds?: string[];
    checkable?: boolean;
    unavailableReason?: string;
  },
): IndependentChecklistItem {
  return {
    item: partial.item,
    description: partial.description,
    expected: partial.expected,
    source: partial.source,
    mustPass: partial.mustPass,
    checkable: partial.checkable ?? true,
    kind: partial.kind,
    referenceAssetIds: partial.referenceAssetIds ?? [],
    unavailableReason: partial.unavailableReason,
  };
}

/**
 * character_design_v2_simple — two semantic checks (traits + consistency).
 * Legacy item ids `design_matches_character_brief` / `no_major_visual_defects` were used before Dec 2026.
 */
export function buildCharacterDesignOpusReqcItems(input: {
  project: ProjectFixture;
  character: ProjectFixture["characters"][number];
  identityIds: string[];
}): IndependentChecklistItem[] {
  const { character, identityIds } = input;
  const marks = character.marks.length
    ? ` Required marks when visible: ${character.marks.map((m) => `${m.description} (own ${m.ownSide})`).join("; ")}.`
    : "";
  const brief = [
    character.presentation,
    `${character.ageYears} years`,
    character.appearance,
    character.faceShape,
    character.skinTone,
    character.eyes,
    character.hair,
    character.build,
  ].filter(Boolean).join(". ");

  return [
    item({
      item: "character_traits_and_marks",
      description: "Do required character traits and distinguishing marks match the authoritative brief?",
      expected: `${brief}${marks} Judge only traits required by the card. Do not invent requirements. A required mark must be visible where framing allows.`,
      source: `character card ${character.code}`,
      mustPass: true,
      kind: "identity",
      referenceAssetIds: identityIds,
      unavailableReason: identityIds.length ? undefined : "No reference attached; judge against the character card only.",
    }),
    item({
      item: "character_design_consistency",
      description: "Does the design consistently represent this character per the brief?",
      expected: `Overall identity and defining appearance match the character card. Not subjective attractiveness or minor stylistic variation. Major unusable defects (corruption, extra faces) fail here.`,
      source: `character card ${character.code}`,
      mustPass: true,
      kind: "identity",
      referenceAssetIds: identityIds,
    }),
  ];
}

export function buildCharacterDesignSemanticItems(input: {
  project: ProjectFixture;
  character: ProjectFixture["characters"][number];
  identityIds: string[];
  checklistVersion?: string;
}): IndependentChecklistItem[] {
  if (
    input.checklistVersion === CHARACTER_DESIGN_OPUS_REQC_VERSION
    || input.checklistVersion === CHARACTER_DESIGN_QC_CHECKLIST_VERSION
  ) {
    return buildCharacterDesignOpusReqcItems(input);
  }
  return buildCharacterDesignOpusReqcItems(input);
}
