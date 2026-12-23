import type { QcReport } from "../schemas.ts";
import type { QcEvaluationRecord } from "./enforce.ts";

export const SEMANTIC_UNAVAILABLE_EVIDENCE = "No image-understanding reviewer is connected";
export const REVIEWER_EXECUTION_FAILED_EVIDENCE = "Vision reviewer execution failed";
export const PENDING_SEMANTIC_REVIEW_EVIDENCE = "Semantic review is pending; an independent qc-reviewer must judge this item from the packet.";

export function answerIsSemanticPlaceholder(evidence: string): boolean {
  return evidence.includes(SEMANTIC_UNAVAILABLE_EVIDENCE)
    || evidence.includes(REVIEWER_EXECUTION_FAILED_EVIDENCE)
    || evidence.includes(PENDING_SEMANTIC_REVIEW_EVIDENCE);
}

export function answerIsSemanticPending(evidence: string): boolean {
  return evidence.includes(PENDING_SEMANTIC_REVIEW_EVIDENCE);
}

/** Answers that may affect overall verdict and workflow (excludes unjudged placeholders). */
export function answersForVerdictLogic(
  answers: Array<{ item: string; mustPass: boolean; answer: "pass" | "fail" | "not_visible"; evidence: string; confidence?: number }>,
  semanticRuntimeReady: boolean,
  technicalItemIds: ReadonlySet<string>,
): Array<{ item: string; mustPass: boolean; answer: "pass" | "fail" | "not_visible"; confidence?: number }> {
  if (semanticRuntimeReady) {
    return answers
      .filter((answer) => !answerIsSemanticPlaceholder(answer.evidence))
      .map(({ item, mustPass, answer, confidence }) => ({ item, mustPass, answer, confidence }));
  }
  return answers
    .filter((answer) => technicalItemIds.has(answer.item))
    .map(({ item, mustPass, answer, confidence }) => ({ item, mustPass, answer, confidence }));
}

/** True when technical QA ran but no vision model judged identity from pixels. */
export function identityObservationIncomplete(report: QcReport | undefined, evaluation: QcEvaluationRecord | null | undefined): boolean {
  if (!report) return true;
  if (evaluation?.semanticAvailable === true) return false;
  const visual = report.answers.filter((answer) => answer.source === "visual");
  if (!visual.length) return true;
  return visual.every((answer) => answerIsSemanticPlaceholder(answer.evidence));
}

/**
 * Studio-facing QC label. Stored qc.json stays authoritative for gates; this separates pending observation from visual fail.
 */
export function qcDisplayStatus(
  storedStatus: string,
  report: QcReport | undefined,
  evaluation: QcEvaluationRecord | null | undefined,
): "pass" | "fail" | "fix" | "pending" | "needs_person" | string {
  if (identityObservationIncomplete(report, evaluation) && storedStatus === "fail") return "pending";
  return storedStatus;
}

export function identityObservationSummary(report: QcReport | undefined, evaluation: QcEvaluationRecord | null | undefined): string {
  if (!report) return "No QC report is stored for this asset.";
  if (identityObservationIncomplete(report, evaluation)) {
    return "Independent visual QC has not completed. Technical checks ran; the vision reviewer was not connected when this asset was saved, so identity was not judged from the picture.";
  }
  const visual = report.answers.filter((answer) => answer.source === "visual" && answer.mustPass);
  const failed = visual.filter((answer) => answer.answer === "fail");
  if (failed.length) {
    return failed.map((answer) => `${answer.item}: ${answer.evidence}`).join(" ");
  }
  const unresolved = visual.filter((answer) => answer.answer === "not_visible");
  if (unresolved.length) {
    return `Some required checks are not_visible: ${unresolved.map((answer) => answer.item).join(", ")}. ${unresolved[0]!.evidence}`;
  }
  return visual.filter((answer) => answer.answer === "pass").map((answer) => `${answer.item}: ${answer.evidence}`).join(" ") || "Required visual checks passed.";
}