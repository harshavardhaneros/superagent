import type { AssetRecord, QcReport } from "../schemas.ts";
import type { QcEvaluationRecord } from "../qc/enforce.ts";
import { markSideEvidenceContradictory } from "../qc/mark-evidence.ts";
import { identityObservationIncomplete } from "../qc/observation-state.ts";
import type { IdentityMarkVerificationRecord } from "./identity-mark-verification.ts";

export type StudioPrimaryLabel =
  | "qc_pass"
  | "needs_human_review"
  | "human_verification_required"
  | "qc_fail"
  | "repair_required"
  | "pending";

export interface StudioAssetDisplay {
  primaryLabel: StudioPrimaryLabel;
  primaryTitle: string;
  qcVerdict: QcReport["verdict"] | "missing";
  workflowState: NonNullable<QcReport["workflowState"]> | "missing";
  automatedQcLine: string;
  reasonLine?: string;
  studioApprovalLine: string;
  cssClass: string;
}

function markSideAnswer(report: QcReport | undefined): { answer: string; evidence: string } | undefined {
  const row = report?.answers.find((a) => a.item === "mark_side");
  if (!row) return undefined;
  return { answer: row.answer, evidence: row.evidence };
}

export function deriveStudioAssetDisplay(input: {
  asset: Pick<AssetRecord, "qcStatus" | "workflowState" | "approval">;
  report: QcReport | undefined;
  evaluation: QcEvaluationRecord | null | undefined;
  markVerification: IdentityMarkVerificationRecord | null | undefined;
  supplementalVision?: { available: boolean; markSide?: { answer: string; evidence: string } } | null;
}): StudioAssetDisplay {
  const approval = input.asset.approval.state;
  const supplemental = input.supplementalVision?.available === true;
  const syntheticReport: QcReport | undefined = supplemental && input.report && identityObservationIncomplete(input.report, input.evaluation)
    ? {
        ...input.report,
        verdict: "fail",
        answers: [
          ...input.report.answers.filter((a) => a.item !== "mark_side"),
          ...(input.supplementalVision?.markSide ? [{
            item: "mark_side",
            mustPass: true,
            answer: input.supplementalVision.markSide.answer as "pass" | "fail" | "not_visible",
            evidence: input.supplementalVision.markSide.evidence,
            source: "visual" as const,
            confidence: 0.95,
          }] : []),
        ],
      }
    : input.report;
  const reportForLogic = syntheticReport ?? input.report;
  const workflowState = (reportForLogic?.workflowState ?? input.asset.workflowState ?? "clear") as NonNullable<QcReport["workflowState"]>;
  const qcVerdict = (reportForLogic?.verdict ?? input.asset.qcStatus ?? "missing") as StudioAssetDisplay["qcVerdict"];
  if ((!input.report || identityObservationIncomplete(input.report, input.evaluation)) && !supplemental) {
    return {
      primaryLabel: "pending",
      primaryTitle: "QC PENDING",
      qcVerdict: typeof qcVerdict === "string" ? qcVerdict : "fail",
      workflowState,
      automatedQcLine: `Automated QC: ${input.report?.verdict?.toUpperCase() ?? input.asset.qcStatus.toUpperCase()} (vision observation incomplete)`,
      reasonLine: "Independent visual QC has not completed on the stored record.",
      studioApprovalLine: `Studio decision: ${approval}`,
      cssClass: "qc-pending",
    };
  }

  const verification = input.markVerification;
  if (verification?.outcome === "mark_wrong_or_absent") {
    return {
      primaryLabel: "qc_fail",
      primaryTitle: "QC FAIL",
      qcVerdict: verification.resultingQcVerdict as QcReport["verdict"],
      workflowState: verification.resultingWorkflowState as NonNullable<QcReport["workflowState"]>,
      automatedQcLine: "Automated QC: Fail",
      reasonLine: "Human verification: identity mark absent or on wrong side.",
      studioApprovalLine: `Studio decision: ${approval}`,
      cssClass: "qc-fail",
    };
  }

  if (qcVerdict === "pass" && workflowState === "clear") {
    return {
      primaryLabel: "qc_pass",
      primaryTitle: "QC PASS",
      qcVerdict: "pass",
      workflowState: "clear",
      automatedQcLine: "Automated QC: Pass",
      studioApprovalLine: `Studio decision: ${approval}`,
      cssClass: "qc-pass",
    };
  }

  if (qcVerdict === "fix") {
    return {
      primaryLabel: "repair_required",
      primaryTitle: "REPAIR REQUIRED",
      qcVerdict: "fix",
      workflowState,
      automatedQcLine: "Automated QC: Fix",
      studioApprovalLine: `Studio decision: ${approval}`,
      cssClass: "qc-fix",
    };
  }

  const mark = input.supplementalVision?.markSide ?? markSideAnswer(reportForLogic);
  const markFailed = mark?.answer === "fail";
  const markContradiction = mark?.evidence ? markSideEvidenceContradictory(mark.evidence) : false;
  const humanResolvedPass = verification?.outcome === "mark_correct_own_right" && qcVerdict === "pass";

  if (humanResolvedPass) {
    return {
      primaryLabel: "qc_pass",
      primaryTitle: "QC PASS",
      qcVerdict: "pass",
      workflowState: "clear",
      automatedQcLine: "Automated QC: Pass (human-verified identity mark)",
      studioApprovalLine: `Studio decision: ${approval}`,
      cssClass: "qc-pass",
    };
  }

  const needsHuman =
    (qcVerdict === "fail" && workflowState === "needs_person")
    || (qcVerdict === "fail" && markFailed && (markContradiction || supplemental || input.evaluation?.semanticAvailable === true))
    || verification?.outcome === "mark_not_verifiable";

  if (needsHuman) {
    const reason = markContradiction
      ? "Identity mark/side requires human inspection (contradictory machine evidence)."
      : markFailed
        ? "Identity mark/side requires human inspection."
        : "Mandatory identity observation requires human review.";
    return {
      primaryLabel: "human_verification_required",
      primaryTitle: "HUMAN VERIFICATION REQUIRED",
      qcVerdict: qcVerdict === "missing" ? "fail" : qcVerdict,
      workflowState: verification?.outcome === "mark_not_verifiable" ? "needs_person" : workflowState,
      automatedQcLine: `Automated QC: ${String(qcVerdict).toUpperCase()}`,
      reasonLine: `Reason: ${reason}`,
      studioApprovalLine: `Studio decision: ${approval}`,
      cssClass: "qc-human-verification",
    };
  }

  return {
    primaryLabel: "qc_fail",
    primaryTitle: "QC FAIL",
    qcVerdict: qcVerdict === "missing" ? "fail" : qcVerdict,
    workflowState,
    automatedQcLine: `Automated QC: ${String(qcVerdict).toUpperCase()}`,
    reasonLine: markFailed ? mark?.evidence : undefined,
    studioApprovalLine: `Studio decision: ${approval}`,
    cssClass: "qc-fail",
  };
}

export function humanVerificationPending(display: StudioAssetDisplay): boolean {
  return display.primaryLabel === "human_verification_required";
}