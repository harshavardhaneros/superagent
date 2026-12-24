import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { AssetRecord, ProjectFixture, QcReport, QcVerdict } from "../schemas.ts";
import { buildImageChecklist, type ApprovedReference } from "./checklist-v2.ts";
import { faceHalves } from "./mark-view.ts";
import { buildIndependentPacket, qcStillApplies, semanticallySelectable, validateIndependentVerdict, type IndependentQcPacket, type IndependentVerdict } from "./independent.ts";
import { PENDING_SEMANTIC_REVIEW_EVIDENCE, SEMANTIC_UNAVAILABLE_EVIDENCE, answerIsSemanticPending, answerIsSemanticPlaceholder, answersForVerdictLogic } from "./observation-state.ts";
import { resolveTaskQcMetadata } from "./task-qc-registry.ts";
import { measureImage, verdictFrom, workflowStateFrom } from "./review.ts";
import { technicalChecks, type TechnicalCheck } from "./technical-v2.ts";
import { inspectLlamaRuntime } from "./llama-runtime.ts";
import { VisionReviewError } from "./vision.ts";

export interface QcEvaluationRecord {
  assetId: string;
  sha256: string;
  inputsHash: string;
  packetId: string;
  lineage: "current" | "stale";
  verdict: QcVerdict;
  semanticAvailable: boolean;
  semanticallySelectable: false;
  storedReviewer: "qc-reviewer" | "image-qc-reviewer";
  independentReviewer: "qc-reviewer";
  sawGenerationPrompt: false;
  approvalWritten: false;
  /** Provider-call ledger id when vision QC used executeVisionPaidCall. */
  visionProviderCallId?: string;
}

export interface AssetEligibility {
  semanticallySelectable: boolean;
  productionEligible: boolean;
  reason: string;
}

const TECHNICAL_IDS = new Set(["image_readable", "aspect_ratio", "not_blank", "no_unwanted_text", "no_watermark", "colour_match", "format"]);

/**
 * Production selection stays off until a separate calibration phase is authorized.
 * A validated semantic pass is still not eligible while this is false.
 */
export const SEMANTIC_PRODUCTION_ELIGIBILITY = false;

/** File, hash, and CPU-build health. This does not load the model or run inference. */
export async function semanticReviewAvailable(): Promise<boolean> {
  const inspection = await inspectLlamaRuntime();
  return inspection.state === "available";
}

export function readQcEvaluation(projectDir: string, assetId: string): QcEvaluationRecord | null {
  const path = join(projectDir, "qc-evaluations", `${assetId}.json`);
  if (!existsSync(path)) return null;
  const parsed = JSON.parse(readFileSync(path, "utf8")) as QcEvaluationRecord;
  if (parsed.assetId !== assetId || (parsed.storedReviewer !== "qc-reviewer" && parsed.storedReviewer !== "image-qc-reviewer") || parsed.independentReviewer !== "qc-reviewer") return null;
  return parsed;
}

/**
 * One eligibility decision for reuse, ranking, and downstream consumption.
 * Human approval is a separate input and is never written here.
 */
export function productionEligibility(input: {
  asset: Pick<AssetRecord, "assetId" | "sha256" | "inputsHash" | "lineage" | "qcStatus" | "approval">;
  evaluation: QcEvaluationRecord | null;
  requireHumanApproval: boolean;
}): AssetEligibility {
  const evaluation = input.evaluation;
  if (!evaluation || !evaluation.packetId || evaluation.assetId !== input.asset.assetId) {
    return { semanticallySelectable: false, productionEligible: false, reason: "No independent QC evaluation is stored for this asset version." };
  }
  if (evaluation.lineage !== input.asset.lineage || !qcStillApplies(evaluation, input.asset)) {
    return { semanticallySelectable: false, productionEligible: false, reason: "The stored QC verdict does not match the current asset hash, inputs, or lineage." };
  }
  if (evaluation.verdict !== input.asset.qcStatus) {
    return { semanticallySelectable: false, productionEligible: false, reason: "The asset QC status does not match the stored evaluation." };
  }
  const semantic = semanticallySelectable({
    semanticAvailable: evaluation.semanticAvailable,
    verdict: evaluation.verdict,
    lineage: input.asset.lineage,
    applies: true,
  });
  if (semantic && !SEMANTIC_PRODUCTION_ELIGIBILITY) {
    return {
      semanticallySelectable: false,
      productionEligible: false,
      reason: "Semantic production eligibility is disabled until calibration is authorized.",
    };
  }
  if (!semantic) {
    return {
      semanticallySelectable: false,
      productionEligible: false,
      reason: evaluation.semanticAvailable ? `QC verdict is ${evaluation.verdict}.` : "Semantic review is unavailable, so this asset is not selectable.",
    };
  }
  if (input.requireHumanApproval && input.asset.approval.state !== "approved") {
    return { semanticallySelectable: true, productionEligible: false, reason: "Machine QC passed. A person has not approved this asset." };
  }
  return { semanticallySelectable: true, productionEligible: true, reason: "The current QC verdict applies and the required approval is present." };
}

/**
 * Builds and validates the independent packet for one stored image.
 * The generation prompt is used only to prove it is absent. It is not copied into the packet.
 * Semantic answers are not_visible. A pass is rejected by the validator while review is unavailable.
 */
export function assessStoredImage(input: {
  asset: AssetRecord;
  bytes: Buffer;
  project: ProjectFixture;
  aspectRatio: string;
  shotCode?: string;
  expressionId?: string;
  referenceView?: string;
  references: ApprovedReference[];
  sceneKeyBytes?: Buffer;
  generationPrompt: string;
  semanticAnswers?: Array<{ item: string; answer: "pass" | "fail" | "not_visible"; evidence: string; confidence: number }>;
  semanticRuntimeReady?: boolean;
  semanticReviewerMode?: "local_cpu" | "paid_gemini" | "defer_to_agent" | "claude_code_opus";
  allowStaleLineage?: boolean;
}): { report: QcReport; evaluation: QcEvaluationRecord; packet: IndependentQcPacket } {
  const measured = measureImage(input.bytes, input.asset.mimeType);
  const scene = input.sceneKeyBytes ? measureImage(input.sceneKeyBytes, "image/png").colour : undefined;
  const technical = technicalChecks({
    measured,
    aspectRatio: input.aspectRatio,
    sceneMean: scene ? { r: scene.meanR, g: scene.meanG, b: scene.meanB } : null,
  });
  const checklist = buildImageChecklist({
    deliverableType: input.asset.deliverableType,
    project: input.project,
    entityCode: input.asset.entityCode,
    shotCode: input.shotCode,
    expressionId: input.expressionId,
    referenceView: input.referenceView ?? (input.asset.deliverableType === "character_reference_sheet" ? input.expressionId : undefined),
    references: input.references,
  });
  if (!input.semanticRuntimeReady) {
    checklist.push({
      item: "semantic_review",
      description: "An image-understanding reviewer judged the required semantic checks.",
      expected: "not checkable",
      source: "semantic reviewer",
      mustPass: true,
      checkable: false,
      kind: "identity",
      referenceAssetIds: [],
      unavailableReason: "Semantic inference is not connected.",
    });
  }
  const packet = buildIndependentPacket({
    asset: {
      assetId: input.asset.assetId,
      deliverableType: input.asset.deliverableType,
      width: input.asset.width,
      height: input.asset.height,
      mimeType: input.asset.mimeType,
      sha256: input.asset.sha256,
      inputsHash: input.asset.inputsHash,
      lineage: input.asset.lineage,
      revision: input.asset.revision,
    },
    references: input.references,
    checklist,
    technical,
    images: packetImages(input.bytes, input.asset.deliverableType, input.asset.mimeType),
  });
  if (input.semanticRuntimeReady) {
    packet.semanticAvailable = true;
    packet.semanticStatus = "available";
  }
  if (input.generationPrompt.length > 12 && JSON.stringify(packet).includes(input.generationPrompt)) {
    throw new VisionReviewError("The independent QC packet contains the generation prompt.");
  }
  const answers = overruleAdvisoryTextFlags(answersFor(packet, technical, input.semanticAnswers, input.semanticReviewerMode));
  const semanticReady = input.semanticRuntimeReady === true;
  const verdictInputs = answersForVerdictLogic(answers, semanticReady, TECHNICAL_IDS);
  let computed = verdictFrom(verdictInputs);
  const mandatoryGap = packet.checklist.some((entry) => entry.mustPass && !entry.checkable);
  const semanticDeferred = input.semanticReviewerMode === "defer_to_agent" && !semanticReady;
  const pendingSemantic = semanticDeferred
    && packet.checklist.some((entry) => entry.checkable && !TECHNICAL_IDS.has(entry.item) && entry.mustPass);
  if (pendingSemantic && computed === "pass") computed = "fail";
  let verdict = mandatoryGap && computed === "pass" ? "fail" : computed;
  if (pendingSemantic) verdict = "fail";
  const observationPending = !semanticReady
    && answers.some((answer) => answerIsSemanticPlaceholder(answer.evidence));
  const workflowState = semanticDeferred && answers.some((answer) => answerIsSemanticPending(answer.evidence))
    ? "needs_person"
    : observationPending
      ? "clear"
      : mandatoryGap && computed === "pass"
        ? "needs_person"
        : workflowStateFrom(
          answers
            .filter((answer) => !answerIsSemanticPlaceholder(answer.evidence))
            .map(({ mustPass, answer, confidence }) => ({ mustPass, answer, confidence })),
        );
  const independent: IndependentVerdict = {
    level: "image_asset",
    targetId: packet.targetId,
    packetId: packet.packetId,
    reviewer: "qc-reviewer",
    verdict,
    answers: answers.map((answer) => ({
      item: answer.item,
      mustPass: answer.mustPass,
      answer: answer.answer,
      confidence: answer.confidence ?? 0,
      evidence: answer.evidence,
    })),
  };
  const validated = validateIndependentVerdict({
    packet,
    verdict: independent,
    current: { sha256: input.asset.sha256, inputsHash: input.asset.inputsHash, lineage: input.asset.lineage },
    forbiddenText: input.generationPrompt,
    allowStaleLineage: input.allowStaleLineage === true,
  });
  return {
    packet,
    report: {
      assetId: input.asset.assetId,
      verdict: validated.verdict,
      answers: answers.map((answer) => ({
        item: answer.item,
        mustPass: answer.mustPass,
        answer: answer.answer,
        evidence: answer.evidence,
        source: TECHNICAL_IDS.has(answer.item) ? "deterministic" as const : "visual" as const,
        evaluationTool: answer.evaluationTool,
        confidence: answer.confidence,
      })),
      reviewer: "qc-reviewer",
      sawGenerationPrompt: false,
      workflowState,
      ...(() => {
        const meta = resolveTaskQcMetadata(input.asset.deliverableType);
        return { checklistVersion: meta.checklistVersion, taskType: meta.taskType };
      })(),
      createdAt: new Date().toISOString(),
    },
    evaluation: {
      assetId: input.asset.assetId,
      sha256: input.asset.sha256,
      inputsHash: input.asset.inputsHash,
      packetId: packet.packetId,
      lineage: input.asset.lineage,
      verdict: validated.verdict,
      semanticAvailable: input.semanticRuntimeReady === true,
      semanticallySelectable: false,
      storedReviewer: "qc-reviewer",
      independentReviewer: "qc-reviewer",
      sawGenerationPrompt: false,
      approvalWritten: validated.approvalWritten,
    },
  };
}

function packetImages(bytes: Buffer, deliverableType: string, mimeType: string): Array<{ label: string; mimeType: string }> {
  const images = [{ label: `generated-${deliverableType}`, mimeType }];
  try {
    faceHalves(bytes);
    images.push({ label: "screen-left face crop", mimeType: "image/png" }, { label: "screen-right face crop", mimeType: "image/png" });
  } catch {
    images.push({ label: "face crops unavailable", mimeType });
  }
  return images;
}

function answersFor(
  packet: IndependentQcPacket,
  technical: TechnicalCheck[],
  semanticAnswers?: Array<{ item: string; answer: "pass" | "fail" | "not_visible"; evidence: string; confidence: number }>,
  semanticReviewerMode?: "local_cpu" | "paid_gemini" | "defer_to_agent" | "claude_code_opus",
) {
  const semanticTool = semanticReviewerMode === "paid_gemini"
    ? "paid_vision" as const
    : semanticReviewerMode === "defer_to_agent"
      ? "pending_reviewer" as const
      : "independent_reviewer" as const;
  const pendingEvidence = semanticReviewerMode === "defer_to_agent"
    ? PENDING_SEMANTIC_REVIEW_EVIDENCE
    : `${SEMANTIC_UNAVAILABLE_EVIDENCE}, so this semantic check was not judged from the picture.`;
  return packet.checklist.filter((entry) => entry.checkable).map((entry) => {
    const measured = technical.find((check) => check.item === entry.item);
    if (measured && (entry.kind === "technical" || TECHNICAL_IDS.has(entry.item))) {
      const answer = measured.result === "pass" || measured.result === "fail" ? measured.result : "not_visible" as const;
      const evidence = measured.evidence.length >= 8 ? measured.evidence : `${measured.evidence} Measured by CPU.`;
      return {
        item: entry.item,
        mustPass: entry.mustPass,
        answer,
        evidence,
        confidence: answer === "not_visible" ? 0 : 1,
        evaluationTool: "image_measurement" as const,
      };
    }
    const judged = semanticAnswers?.find((item) => item.item === entry.item);
    if (judged) {
      return {
        item: entry.item,
        mustPass: entry.mustPass,
        answer: judged.answer,
        evidence: judged.evidence,
        confidence: judged.confidence,
        evaluationTool: semanticTool,
      };
    }
    return {
      item: entry.item,
      mustPass: entry.mustPass,
      answer: "not_visible" as const,
      evidence: pendingEvidence,
      confidence: 0,
      evaluationTool: semanticTool,
    };
  });
}

/**
 * On photographic environments the margin/corner pixel flags are advisory (mustPass false). When the
 * reviewer has looked at the whole frame and passed no_visible_text_or_watermark, a pixel flag is
 * overruled rather than downgrading the verdict to "fix".
 */
export function overruleAdvisoryTextFlags<T extends { item: string; answer: string; mustPass?: boolean; evidence: string }>(answers: T[]): T[] {
  // Shot frames (storyboard, keyframes) judge text and watermarks in storyboard_text.
  const visual = answers.find((answer) => answer.item === "no_visible_text_or_watermark")
    ?? answers.find((answer) => answer.item === "storyboard_text")
    ?? answers.find((answer) => answer.item === "prop_only_the_object");
  if (!visual || visual.answer !== "pass") return answers;
  return answers.map((answer) =>
    (answer.item === "no_unwanted_text" || answer.item === "no_watermark") && answer.mustPass === false && answer.answer === "fail"
      ? { ...answer, answer: "not_applicable", evidence: `${answer.evidence} Overruled: the reviewer checked the frame visually and found no text or watermark.` }
      : answer);
}
