import { labelledFaceCropsFromTarget } from "./face-crops.ts";
import { markSideEvidenceContradictory } from "./mark-evidence.ts";

export type MarkSideInspectionVerdict = "pass" | "fail" | "not_visible" | "human_review_required";

export interface MarkSideInspection {
  view: string;
  assetId: string;
  faceOrientationNote: string;
  ownRightBrowInFrame: boolean | "uncertain";
  scarOnOwnRightObservable: boolean | "uncertain";
  reviewerAnswer?: string;
  reviewerEvidence?: string;
  reviewerContradiction: boolean;
  comparisonToParentDesign: string;
  recommendedMachineAnswer: MarkSideInspectionVerdict;
  evidenceForHuman: string;
}

/**
 * CPU-side orientation and scar notes for human review. Does not call paid vision APIs.
 * Establishes screen-left vs own-right using view geometry and crop labels.
 */
export function inspectMarkSideForReferenceView(input: {
  assetId: string;
  view: string;
  targetBytes: Buffer;
  parentDesignPassedMarkSide: boolean;
  reviewerAnswer?: "pass" | "fail" | "not_visible";
  reviewerEvidence?: string;
}): MarkSideInspection {
  const crops = labelledFaceCropsFromTarget(input.targetBytes);
  const hasCrops = crops.length === 2;
  const contradiction = input.reviewerEvidence ? markSideEvidenceContradictory(input.reviewerEvidence) : false;

  let faceOrientationNote = "Orientation not estimated.";
  let ownRightBrowInFrame: boolean | "uncertain" = "uncertain";
  let scarOnOwnRightObservable: boolean | "uncertain" = "uncertain";

  if (input.view === "back") {
    faceOrientationNote = "Back view: face and eyebrows are not visible.";
    ownRightBrowInFrame = false;
    scarOnOwnRightObservable = false;
  } else if (input.view === "front") {
    faceOrientationNote = "Frontal view: both brows are in frame; own-right maps to screen-left when facing camera.";
    ownRightBrowInFrame = true;
    scarOnOwnRightObservable = input.reviewerAnswer === "pass" ? true : "uncertain";
  } else if (input.view === "three_quarter") {
    faceOrientationNote = "Three-quarter view: own-right brow is usually on screen-left when the face turns slightly; inspect SCREEN-LEFT crop.";
    ownRightBrowInFrame = hasCrops;
    if (input.reviewerAnswer === "fail" && input.parentDesignPassedMarkSide) {
      scarOnOwnRightObservable = "uncertain";
    } else if (input.reviewerAnswer === "pass") {
      scarOnOwnRightObservable = true;
    }
  } else if (input.view === "profile") {
    faceOrientationNote = "Profile view: determine facing direction first. When the subject faces screen-right, the visible cheek/ear is typically own-right; own-right eyebrow may be on screen-right half of the face crop.";
    ownRightBrowInFrame = hasCrops;
    if (contradiction) {
      scarOnOwnRightObservable = "uncertain";
    } else if (input.reviewerAnswer === "pass") {
      scarOnOwnRightObservable = true;
    }
  }

  let recommendedMachineAnswer: MarkSideInspectionVerdict = "human_review_required";
  if (input.view === "back") {
    recommendedMachineAnswer = "not_visible";
  } else if (contradiction) {
    recommendedMachineAnswer = "human_review_required";
  } else if (input.reviewerAnswer === "pass" && !contradiction) {
    recommendedMachineAnswer = "pass";
  } else if (input.reviewerAnswer === "fail" && input.view === "three_quarter" && input.parentDesignPassedMarkSide) {
    recommendedMachineAnswer = "human_review_required";
  } else if (input.reviewerAnswer === "fail" && input.view === "profile" && contradiction) {
    recommendedMachineAnswer = "human_review_required";
  } else if (input.reviewerAnswer === "fail") {
    recommendedMachineAnswer = "human_review_required";
  }

  const evidenceForHuman = [
    faceOrientationNote,
    hasCrops ? "SCREEN-LEFT and SCREEN-RIGHT eyebrow crops are attached for this asset." : "Face crops could not be built from the PNG.",
    input.reviewerEvidence ? `Gemini 3.1 Pro mark_side: ${input.reviewerAnswer}. ${input.reviewerEvidence}` : "No supplemental vision evidence stored.",
    contradiction ? "Reviewer evidence is internally contradictory; do not treat the machine fail as final without visual confirmation." : "",
    input.parentDesignPassedMarkSide
      ? "Approved parent design passed mark_side (own-right eyebrow scar on screen-left)."
      : "Parent design mark_side did not pass; compare carefully.",
  ].filter(Boolean).join(" ");

  return {
    view: input.view,
    assetId: input.assetId,
    faceOrientationNote,
    ownRightBrowInFrame,
    scarOnOwnRightObservable,
    reviewerAnswer: input.reviewerAnswer,
    reviewerEvidence: input.reviewerEvidence,
    reviewerContradiction: contradiction,
    comparisonToParentDesign: input.parentDesignPassedMarkSide
      ? "Parent front design shows own-right eyebrow scar; use it as the identity anchor."
      : "Parent design scar certification unavailable.",
    recommendedMachineAnswer,
    evidenceForHuman,
  };
}