import type { QcReport } from "../schemas.ts";
import type { IndependentChecklistItem } from "./checklist-v2.ts";
import { readQcEvaluation } from "./enforce.ts";
import { answerIsSemanticPlaceholder } from "./observation-state.ts";

export type FailureClass =
  | "genuine_visual_mismatch"
  | "identity_continuity_mismatch"
  | "expression_mismatch"
  | "composition_framing_mismatch"
  | "technical_failure"
  | "false_positive_measurement"
  | "non_applicable_checklist"
  | "reviewer_uncertainty"
  | "missing_source_requirement";

const TECHNICAL = new Set(["image_readable", "aspect_ratio", "not_blank", "no_unwanted_text", "no_watermark", "colour_match", "format"]);

export function classifyFailureClass(itemId: string, checklist: IndependentChecklistItem[]): FailureClass {
  const spec = checklist.find((row) => row.item === itemId);
  if (!spec || !spec.checkable) return "non_applicable_checklist";
  if (TECHNICAL.has(itemId)) return "technical_failure";
  if (itemId === "requested_expression_present" || itemId.startsWith("expression_") || itemId === "expression_match") return "expression_mismatch";
  if (
    itemId === "character_identity"
    || itemId === "character_traits_and_marks"
    || itemId === "character_design_consistency"
    || itemId === "identifying_marks_own_side"
    || spec.kind === "identity"
    || itemId === "mark_side"
    || itemId === "identity_matches_reference"
    || itemId === "design_matches_character_brief"
  ) return "identity_continuity_mismatch";
  if (itemId === "requested_view_match") return "genuine_visual_mismatch";
  if (spec.kind === "composition" || itemId.includes("framing")) return "composition_framing_mismatch";
  return "genuine_visual_mismatch";
}

/** Same floor as qc/review.ts verdictFrom: a must-pass pass below it makes the verdict "fail". */
export const LOW_CONFIDENCE_PASS = 0.6;

export function isLowConfidenceMustPass(row: { mustPass?: boolean; answer: string; confidence?: number }): boolean {
  return Boolean(row.mustPass) && row.answer === "pass" && row.confidence !== undefined && row.confidence < LOW_CONFIDENCE_PASS;
}

export function classifyReportFailures(
  report: QcReport,
  checklist: IndependentChecklistItem[],
): Array<{ item: string; answer: string; evidence: string; failureClass: FailureClass }> {
  return report.answers
    .filter((row) => row.answer === "fail" || (row.mustPass && row.answer === "not_visible") || isLowConfidenceMustPass(row))
    .map((row) => ({
      item: row.item,
      answer: row.answer,
      // A must-pass "pass" below the confidence floor fails the image (review.ts): repair it like a fail,
      // naming the doubt, instead of sending the generator a generic "correct every failure".
      evidence: isLowConfidenceMustPass(row) ? `Borderline, judged only ${row.confidence} sure: ${row.evidence}` : row.evidence,
      failureClass: classifyFailureClass(row.item, checklist),
    }));
}

/** Failures that must not trigger paid regeneration. */
export function isRepairIneligibleFailure(failureClass: FailureClass, answer: string): boolean {
  if (failureClass === "non_applicable_checklist") return true;
  if (failureClass === "missing_source_requirement") return true;
  if (failureClass === "reviewer_uncertainty" || answer === "not_visible") return true;
  if (failureClass === "false_positive_measurement") return true;
  return false;
}

export function actionableRepairFailures(input: {
  report: QcReport;
  checklist: IndependentChecklistItem[];
  evaluation: ReturnType<typeof readQcEvaluation>;
}): Array<{ item: string; evidence: string; failureClass: FailureClass }> {
  if (input.report.verdict === "pass") return [];
  if (input.evaluation && !input.evaluation.semanticAvailable && input.report.answers.some((a) => answerIsSemanticPlaceholder(a.evidence))) {
    return [];
  }
  return classifyReportFailures(input.report, input.checklist)
    .filter((row) => !isRepairIneligibleFailure(row.failureClass, row.answer))
    .map((row) => ({ item: row.item, evidence: row.evidence, failureClass: row.failureClass }));
}