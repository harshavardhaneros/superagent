import type { AssetRecord, ProjectFixture, QcReport } from "../schemas.ts";
import type { ApprovedReference, IndependentChecklistItem } from "./checklist-v2.ts";
import { actionableRepairFailures } from "./failure-classification.ts";
import { readQcEvaluation } from "./enforce.ts";

const PRESERVE_PRIORITY = [
  "character_identity",
  "identity_matches_reference",
  "requested_expression_present",
  "age_appearance",
  "skin_tone",
  "hair_style",
  "eye_colour",
  "mark_side",
  "body_proportions",
];

function describePreserve(passed: Array<{ item: string; evidence: string }>, checklist: IndependentChecklistItem[], project: ProjectFixture, asset: Pick<AssetRecord, "entityCode" | "view">): string[] {
  const lines: string[] = [];
  for (const id of PRESERVE_PRIORITY) {
    const hit = passed.find((row) => row.item === id);
    if (hit) lines.push(`Keep ${id.replaceAll("_", " ")} as already correct (${hit.evidence.slice(0, 80)}).`);
  }
  const def = project.expressions?.find((e) => e.characterCode === asset.entityCode && e.id === asset.view);
  if (def) {
    lines.push(`Do not change: ${def.mustNotChange.join("; ")}.`);
    lines.push(`Preserve unchanged features: ${def.unchanged.join("; ")}.`);
  }
  const checkablePassed = passed.filter((row) => checklist.find((c) => c.item === row.item && c.checkable));
  if (checkablePassed.length > 4) {
    lines.push("Preserve every visual property that already passed QC unless listed below for correction.");
  }
  return lines;
}

function correctionLine(
  itemId: string,
  evidence: string,
  checklist: IndependentChecklistItem[],
  deliverableType?: AssetRecord["deliverableType"],
): string {
  const spec = checklist.find((row) => row.item === itemId);
  const expected = spec?.expected ?? itemId;

  if (itemId === "requested_expression_present" || itemId === "expression_mouth" || itemId === "expression_match" || itemId === "expression_emotion") {
    return `Correct only the visible expression: the image must communicate ${expected}. Observed problem: ${evidence}. Do not change character identity, framing, or unrelated features.`;
  }
  if (itemId === "character_identity" || itemId === "identity_matches_reference") {
    return `Correct only character identity to match the approved reference (${expected}). Observed: ${evidence}. Preserve the assigned expression and composition unless identity requires a full regen.`;
  }
  if (itemId === "expression_framing" || itemId === "framing") {
    return `Correct only the framing: ${expected}. Observed problem: ${evidence}. Do not change the expression, character design, or identity.`;
  }
  if (itemId === "mark_side") {
    return `Correct only the identifying mark placement to match the approved reference (${expected}). Observed problem: ${evidence}. Do not mirror the face or redesign identity.`;
  }
  if (itemId === "character_traits_and_marks" || itemId === "design_matches_character_brief") {
    return `Add or correct only the required character traits and distinguishing marks described in the brief (${expected}). Observed defect: ${evidence}. Preserve facial structure, hair, skin tone, eyes, clothing and composition. Do not add unrelated marks or freckles-only texture where a distinct scar is required.`;
  }
  if (itemId === "requested_view_match") {
    const view = expected.toLowerCase();
    if (view.includes("three_quarter") || view.includes("three quarter")) {
      return [
        `Correct head orientation to a genuine three-quarter reference view (${expected}).`,
        `Use the approved Stage 1 character design as the identity reference and the failed image as the image to correct.`,
        `Observed mismatch: ${evidence}.`,
        `Turn the face to an intermediate angle (roughly 30–45°): both front and side planes visible, far eye narrower but not a frontal face with sideways gaze.`,
        `Preserve character identity, hair, skin, marks, clothing and neutral expression.`,
      ].join(" ");
    }
    if (view.includes("back")) {
      return [
        `Correct to a genuine back reference view: rear of head and upper body toward the camera.`,
        `Facial features should not be visible. Do not require face evidence for identity—use hair shape, nape, shoulders, clothing and silhouette vs the frozen design.`,
        `Observed mismatch: ${evidence}.`,
        `Preserve approved character identity traits visible from behind (hair, build, clothing).`,
      ].join(" ");
    }
    if (view.includes("front")) {
      return [
        `Correct to a frontal reference view: face and shoulders toward the camera.`,
        `Observed mismatch: ${evidence}.`,
        `Preserve frozen character identity, hairstyle, age, clothing and neutral expression.`,
      ].join(" ");
    }
    if (view.includes("profile") && !view.includes("three")) {
      return [
        `Correct the head and upper-body orientation to a genuine side profile (${expected}).`,
        `The current QC failure: ${evidence}`,
        `Success condition: true side view—far eye must not show (no iris/lashes past nose bridge); only one eye visible; clear nose/lips/chin silhouette.`,
        `Rotate the subject further into a true side view if the image still reads as three-quarter.`,
        `Preserve the approved character identity, hairstyle, facial structure, age, clothing and overall visual style from the frozen Stage 1 design.`,
      ].join(" ");
    }
    return [
      `Correct head orientation to match the requested reference view (${expected}).`,
      `Use the approved Stage 1 character design as the identity reference and the failed image as the image to correct.`,
      `Observed mismatch: ${evidence}.`,
      `Preserve character identity, hair, skin, marks where visible, clothing and neutral expression unless the view change requires otherwise.`,
      `Correct head yaw — do not change gaze independently of the intended view.`,
    ].join(" ");
  }
  if (itemId === "character_identity" && deliverableType === "character_reference_sheet") {
    return [
      `Correct the character identity to match the supplied approved Stage 1 design.`,
      `The current QC failure is: ${evidence}.`,
      `Correct this mismatch while preserving the requested view orientation.`,
      `Preserve all valid framing, pose and background properties. Do not change the requested orientation while correcting identity.`,
    ].join(" ");
  }
  if (itemId.startsWith("expression_")) {
    return `Correct ${itemId.replaceAll("_", " ")}: required ${expected}. Observed: ${evidence}. Leave every other passed feature unchanged.`;
  }
  // Imperative first: tell the generator what the picture MUST show, then what the last one got wrong.
  return `MUST FIX ${itemId.replaceAll("_", " ")}. The picture must show: ${expected}. The previous picture was wrong: ${evidence.replace(/^Borderline, judged only [\d.]+ sure: /, "")} Make the required version unmistakable.`;
}

/**
 * Builds one coherent targeted regeneration prompt from QC failures and passed items.
 */
export function buildTargetedRepairPrompt(input: {
  project: ProjectFixture;
  asset: Pick<AssetRecord, "deliverableType" | "entityCode" | "view">;
  report: QcReport;
  checklist: IndependentChecklistItem[];
  references: ApprovedReference[];
  evaluation?: ReturnType<typeof readQcEvaluation>;
}): { prompt: string; failedItemIds: string[]; preserveItems: string[] } {
  const failures = actionableRepairFailures({
    report: input.report,
    checklist: input.checklist,
    evaluation: input.evaluation ?? null,
  });
  if (!failures.length) {
    return { prompt: "", failedItemIds: [], preserveItems: [] };
  }

  const passed = input.report.answers.filter((row) => row.answer === "pass").map((row) => ({ item: row.item, evidence: row.evidence }));
  const preserveLines = describePreserve(passed, input.checklist, input.project, input.asset);
  const correctionLines = failures
    .sort((left, right) => (left.failureClass === "identity_continuity_mismatch" ? -1 : 0) - (right.failureClass === "identity_continuity_mismatch" ? -1 : 0))
    .map((row) => correctionLine(row.item, row.evidence, input.checklist, input.asset.deliverableType));

  const ref = input.references.find((r) => r.role === "character_identity" && r.approved);
  const refLine = ref ? `Use approved Stage 1 character design reference ${ref.assetId} as the authoritative identity anchor.` : "";
  const character = input.project.characters.find((c) => c.code === input.asset.entityCode);
  const nameLine = character?.name ? `Character: ${character.name} (${input.asset.entityCode}). ${input.asset.deliverableType === "expression_set" ? "Requested expression" : "Requested orientation"}: ${input.asset.view ?? "unknown"}.` : "";

  const prompt = [
    "Targeted image correction (full regeneration, not a region patch).",
    nameLine,
    refLine,
    ...preserveLines,
    ...correctionLines,
    "Do not introduce new creative changes or requirements absent from the original specification.",
  ]
    .filter(Boolean)
    .join(" ");

  return {
    prompt,
    failedItemIds: failures.map((row) => row.item),
    preserveItems: passed.map((row) => row.item),
  };
}

/** @deprecated name — use buildTargetedRepairPrompt */
export function correctionFromStructuredReport(
  project: ProjectFixture,
  asset: Pick<AssetRecord, "deliverableType" | "entityCode" | "view">,
  report: QcReport,
  checklist: IndependentChecklistItem[],
  references: ApprovedReference[],
): string {
  return buildTargetedRepairPrompt({ project, asset, report, checklist, references }).prompt || report.repairHint || "Correct every mandatory QC failure. Keep every unspecified feature.";
}