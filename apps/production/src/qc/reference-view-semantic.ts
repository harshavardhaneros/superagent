import type { ProjectFixture } from "../schemas.ts";
import type { IndependentChecklistItem } from "./checklist-v2.ts";

/** Legacy version on historical submissions. */
export const REFERENCE_VIEW_QC_CHECKLIST_VERSION_LEGACY = "reference_view_v1";

/** Simplified reference-view semantic QC. */
export const REFERENCE_VIEW_QC_CHECKLIST_VERSION = "reference_view_v2_simple";

const VIEW_LABELS: Record<string, string> = {
  front: "front view (subject faces camera)",
  profile: "side profile view",
  three_quarter: "three-quarter view (roughly 30–60° from camera)",
  back: "back view (subject turned away, hair and shoulders visible)",
};

function item(
  partial: Pick<IndependentChecklistItem, "item" | "description" | "expected" | "source" | "mustPass" | "kind"> & {
    identityIds: string[];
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
    checkable: partial.checkable ?? (partial.identityIds.length > 0 || partial.item === "requested_view_match"),
    kind: partial.kind,
    referenceAssetIds: partial.identityIds,
    unavailableReason: partial.unavailableReason,
  };
}

/** reference_view_v2_simple — orientation + identity (view-aware adjustments in reference-view-checklist.ts). */
export function buildReferenceViewSemanticItems(input: {
  project: ProjectFixture;
  character: ProjectFixture["characters"][number];
  referenceView?: string;
  identityIds: string[];
}): IndependentChecklistItem[] {
  const { character, identityIds, referenceView } = input;
  const viewKey = referenceView ?? "front";
  const viewExpected = VIEW_LABELS[viewKey] ?? `${viewKey.replaceAll("_", " ")} reference`;

  return [
    item({
      item: "requested_view_match",
      description: "Does the image show the requested reference view orientation?",
      expected: viewExpected,
      source: "generation task metadata",
      mustPass: true,
      kind: "composition",
      identityIds,
      checkable: Boolean(referenceView),
      unavailableReason: referenceView ? undefined : "View slot metadata missing.",
    }),
    item({
      item: "character_identity",
      description: "Is the character reasonably consistent with the approved character design?",
      expected: `${character.presentation}, ${character.faceShape}, ${character.hair}. Same person as the parent design where features are visible for this view. Features hidden by the requested angle are not required.`,
      source: `character ${character.code} + parent design`,
      mustPass: true,
      kind: "identity",
      identityIds,
      unavailableReason: identityIds.length ? undefined : "No parent design reference attached.",
      checkable: identityIds.length > 0 || Boolean(character.code),
    }),
  ];
}