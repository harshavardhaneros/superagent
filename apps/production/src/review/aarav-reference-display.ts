import type { AssetRecord, QcReport } from "../schemas.ts";
import type { QcEvaluationRecord } from "../qc/enforce.ts";
import { markSideEvidenceContradictory } from "../qc/mark-evidence.ts";
import { identityObservationIncomplete, identityObservationSummary } from "../qc/observation-state.ts";
import { technicalQualifiesFromReport } from "../workflows/gates.ts";
import type { IdentityMarkVerificationRecord } from "./identity-mark-verification.ts";
import type { StudioAssetDisplay } from "./studio-display.ts";

export type AaravReferencePresentation = {
  studioDisplay: StudioAssetDisplay;
  userFacingWorkflow: string;
  observation: string;
  automatedAuditLine: string;
};

export function isAaravReferenceSheet(projectId: string, asset: Pick<AssetRecord, "entityCode" | "deliverableType">): boolean {
  return projectId === "AARAV_DEMO" && asset.entityCode === "AARAV" && asset.deliverableType === "character_reference_sheet";
}

function markSideAnswer(report: QcReport | undefined): { answer: string; evidence: string } | undefined {
  const row = report?.answers.find((a) => a.item === "mark_side");
  if (!row) return undefined;
  return { answer: row.answer, evidence: row.evidence };
}

function automatedVisualPass(report: QcReport | undefined, qcVerdict: string, workflowState: string): boolean {
  if (!report || qcVerdict !== "pass" || workflowState !== "clear") return false;
  const visualMustPass = report.answers.filter((a) => a.mustPass && !["image_readable", "aspect_ratio", "not_blank", "no_unwanted_text", "no_watermark"].includes(a.item));
  return visualMustPass.every((a) => a.answer === "pass");
}

/** Two primary QC states for Aarav reference views; repair when hard technical checks fail. */
export function deriveAaravReferenceStudioDisplay(input: {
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

  if (!technicalQualifiesFromReport(reportForLogic)) {
    return {
      primaryLabel: "repair_required",
      primaryTitle: "REPAIR REQUIRED",
      qcVerdict,
      workflowState,
      automatedQcLine: "Automated QC: hard technical check failed",
      reasonLine: "The image is not technically usable. Regenerate or repair before Studio approval.",
      studioApprovalLine: `Studio decision: ${approval}`,
      cssClass: "qc-fix",
    };
  }

  if (input.asset.approval.state === "approved" && input.asset.approval.channel === "studio") {
    return {
      primaryLabel: "qc_pass",
      primaryTitle: "QC PASS",
      qcVerdict,
      workflowState: "clear",
      automatedQcLine: "Studio accepted this reference view.",
      studioApprovalLine: `Studio decision: approved`,
      cssClass: "qc-pass",
    };
  }

  if (automatedVisualPass(reportForLogic, qcVerdict, workflowState)) {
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

  const mark = input.supplementalVision?.markSide ?? markSideAnswer(reportForLogic);
  const markFailed = mark?.answer === "fail" || mark?.answer === "not_visible";
  const markContradiction = mark?.evidence ? markSideEvidenceContradictory(mark.evidence) : false;
  const incomplete = !input.report || (identityObservationIncomplete(input.report, input.evaluation) && !supplemental);
  const reason = incomplete
    ? "Automated visual QC is incomplete; a human should judge suitability."
    : markContradiction
      ? "Automated identity observation is contradictory."
      : markFailed
        ? "Automated identity/mark observation needs human judgement."
        : workflowState === "needs_person"
          ? "Automated QC flagged visual review."
          : "Automated visual or identity checks did not fully pass.";

  return {
    primaryLabel: "needs_human_review",
    primaryTitle: "NEEDS HUMAN REVIEW",
    qcVerdict: qcVerdict === "missing" ? "fail" : qcVerdict,
    workflowState,
    automatedQcLine: incomplete ? "Automated QC: incomplete vision record" : `Automated QC: ${String(qcVerdict).toUpperCase()}`,
    reasonLine: reason,
    studioApprovalLine: `Studio decision: ${approval}`,
    cssClass: "qc-human-verification",
  };
}

export function aaravReferenceStudioApproveAllowed(display: StudioAssetDisplay): boolean {
  return display.primaryLabel === "qc_pass" || display.primaryLabel === "needs_human_review";
}

export function aaravUserFacingWorkflow(display: StudioAssetDisplay): string {
  if (display.primaryLabel === "needs_human_review") return "NEEDS HUMAN REVIEW";
  if (display.primaryLabel === "repair_required") return "REPAIR REQUIRED";
  return display.primaryLabel === "qc_pass" ? "clear" : "clear";
}

export function aaravReferenceObservation(input: {
  asset: Pick<AssetRecord, "qcStatus" | "workflowState">;
  report: QcReport | undefined;
  evaluation: QcEvaluationRecord | null | undefined;
  supplementalVision?: { available: boolean; markSide?: { answer: string; evidence: string } } | null;
  studioDisplay: StudioAssetDisplay;
}): string {
  if (input.supplementalVision?.markSide) {
    return `Supplemental vision (Gemini 3.1 Pro): mark_side ${input.supplementalVision.markSide.answer}. ${input.supplementalVision.markSide.evidence}`;
  }
  if (identityObservationIncomplete(input.report, input.evaluation)) {
    return "Human review required: the stored placeholder record has no connected vision judgement on the face. Use the full images and checklist below; Studio approval is the final visual decision.";
  }
  const summary = identityObservationSummary(input.report, input.evaluation);
  if (input.studioDisplay.primaryLabel === "needs_human_review") {
    return summary || (input.studioDisplay.reasonLine ?? "Automated visual checks need human review.");
  }
  return summary;
}

/** Single canonical presentation for Aarav reference-view Studio pages. */
export function aaravReferencePresentation(input: {
  asset: AssetRecord;
  report: QcReport | undefined;
  evaluation: QcEvaluationRecord | null | undefined;
  markVerification: IdentityMarkVerificationRecord | null | undefined;
  supplementalVision?: { available: boolean; markSide?: { answer: string; evidence: string } } | null;
}): AaravReferencePresentation {
  const studioDisplay = deriveAaravReferenceStudioDisplay(input);
  return {
    studioDisplay,
    userFacingWorkflow: aaravUserFacingWorkflow(studioDisplay),
    observation: aaravReferenceObservation({
      asset: input.asset,
      report: input.report,
      evaluation: input.evaluation,
      supplementalVision: input.supplementalVision,
      studioDisplay,
    }),
    automatedAuditLine: `Stored automated verdict ${input.asset.qcStatus}, workflow ${input.asset.workflowState ?? "clear"} (audit; not the primary Studio label).`,
  };
}