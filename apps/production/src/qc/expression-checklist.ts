import type { ExpressionDefinition, ProjectFixture } from "../schemas.ts";
import type { ApprovedReference, IndependentChecklistItem } from "./checklist-v2.ts";
import { expressionIdentityReferenceIds, expressionPrimaryReferenceId } from "./reference-roles.ts";

/** Active expression semantic QC version (stored on new qc reports). */
export const EXPRESSION_QC_CHECKLIST_VERSION = "v2_simple";

/** Legacy batch / historical evaluations that used per-feature expression rows. */
export const EXPRESSION_QC_CHECKLIST_VERSION_LEGACY = "v1_detailed";

export function detectExpressionChecklistVersion(report: { answers: Array<{ item: string }> }): string {
  if (report.answers.some((row) => row.item === "character_identity" || row.item === "requested_expression_present")) {
    return EXPRESSION_QC_CHECKLIST_VERSION;
  }
  if (report.answers.some((row) => row.item.startsWith("expression_") && row.item !== "expression_framing")) {
    return EXPRESSION_QC_CHECKLIST_VERSION_LEGACY;
  }
  return EXPRESSION_QC_CHECKLIST_VERSION_LEGACY;
}

function item(
  id: string,
  description: string,
  expected: string,
  source: string,
  mustPass: boolean,
  kind: IndependentChecklistItem["kind"],
  checkable = true,
  referenceAssetIds: string[] = [],
  unavailableReason?: string,
): IndependentChecklistItem {
  return { item: id, description, expected, source, mustPass, checkable, kind, referenceAssetIds, unavailableReason };
}

function expressionDef(project: ProjectFixture, characterCode: string, expressionId: string): ExpressionDefinition | undefined {
  return project.expressions?.find((entry) => entry.characterCode === characterCode && entry.id === expressionId);
}

/**
 * Simplified expression semantic checklist: character identity + requested expression presence only.
 * Technical checks are attached separately in checklist-v2 (image_readable, aspect_ratio, etc.).
 */
export function buildExpressionImageChecklist(input: {
  project: ProjectFixture;
  characterCode: string;
  expressionId: string;
  references: ApprovedReference[];
}): IndependentChecklistItem[] {
  const def = expressionDef(input.project, input.characterCode, input.expressionId);
  const character = input.project.characters.find((entry) => entry.code === input.characterCode);
  const identityRefs = expressionIdentityReferenceIds(input.references);
  const designOnly = input.references.filter(
    (r) => r.approved && r.lineage === "current" && r.deliverableType === "character_design",
  );
  const primaryRef = designOnly[0]?.assetId ?? expressionPrimaryReferenceId(input.references);

  if (!character) {
    return [
      item(
        "character_identity",
        "Does the person shown match the assigned character's approved reference identity?",
        "Match approved character reference; cannot determine → not_visible.",
        `character ${input.characterCode}`,
        true,
        "identity",
        false,
        identityRefs,
        "No character card on the project.",
      ),
      item(
        "requested_expression_present",
        "Is the assigned expression visibly communicated?",
        input.expressionId,
        "expression assignment",
        true,
        "continuity",
        Boolean(def),
        identityRefs.length ? identityRefs : primaryRef ? [primaryRef] : [],
        def ? undefined : `No expression bible entry for ${input.characterCode} ${input.expressionId}.`,
      ),
    ];
  }

  const identityExpected = [
    `${character.name} (${character.presentation}).`,
    character.faceShape,
    character.eyes,
    character.hair,
    character.build,
    "Match the approved reference identity. Harmless lighting, pose, or expression variation alone is not a fail.",
    "Do not fail for every mole/scar micro-detail unless identity is clearly wrong.",
  ].filter(Boolean).join(" ");

  const expressionLabel = def?.label ? `${def.id} (${def.label})` : def?.id ?? input.expressionId;
  const expressionExpected = def
    ? `Assigned expression: ${expressionLabel}. The face should visibly read as ${expressionLabel}. Judge overall emotion, not brow angle, tears, mouth opening, or micro-features.${def.label ? ` Expected cues: ${def.facialMuscles} Eyes: ${def.eyes}. Treat cues as guidance; the overall read decides.` : ""}`
    : input.expressionId;

  return [
    item(
      "character_identity",
      "Does the person shown match the assigned character's approved reference identity?",
      identityExpected,
      `character card ${character.code}`,
      true,
      "identity",
      identityRefs.length > 0,
      identityRefs,
      identityRefs.length ? undefined : "No current approved identity reference is attached.",
    ),
    item(
      "requested_expression_present",
      "Is the assigned expression visibly communicated by the character in this image?",
      expressionExpected,
      def ? `expression bible ${def.characterCode} ${def.id}` : `expression ${input.expressionId}`,
      true,
      "continuity",
      Boolean(def),
      primaryRef ? [primaryRef] : [],
      def ? undefined : `No expression bible entry for ${input.characterCode} ${input.expressionId}.`,
    ),
  ];
}

/** Compact spec sent to the vision reviewer for expression_set (no micro-feature bible). */
export function expressionSpecForReviewer(project: ProjectFixture, characterCode: string, expressionId: string): Record<string, unknown> | null {
  const def = expressionDef(project, characterCode, expressionId);
  const character = project.characters.find((entry) => entry.code === characterCode);
  if (!character) return null;
  return {
    checklistVersion: EXPRESSION_QC_CHECKLIST_VERSION,
    characterCode,
    characterName: character.name,
    assignedExpression: expressionId,
    expressionSummary: def ? `${def.id}: overall visible ${def.id} emotion` : expressionId,
    reviewerQuestions: [
      "character_identity: Does the person match the approved reference character?",
      "requested_expression_present: Is the assigned expression visibly communicated?",
    ],
    doNotRequire: [
      "specific eyebrow angles",
      "tears or absence of tears",
      "eye moisture",
      "exact mouth open/closed",
      "facial micro-features from the generation prompt",
    ],
  };
}