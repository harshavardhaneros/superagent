import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { characterCardSummary } from "../look/character-card.ts";
import type { AssetRecord, ProjectFixture } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import type { ApprovedReference } from "./checklist-v2.ts";
import { buildImageChecklist } from "./checklist-v2.ts";
import { executeVisionReview, prepareVisionRequest } from "./gemini-reviewer.ts";
import { buildIndependentPacket } from "./independent.ts";
import { REVIEWER_EXECUTION_FAILED_EVIDENCE, SEMANTIC_UNAVAILABLE_EVIDENCE } from "./observation-state.ts";
import { buildReviewerPayload } from "./reviewer-host.ts";
import { expressionSpecForReviewer } from "./expression-checklist.ts";
import type { SemanticCollection } from "./semantic-reviewer.ts";
import { semanticItems } from "./semantic-reviewer.ts";
import { measureImage } from "./review.ts";
import { technicalChecks } from "./technical-v2.ts";
import { executeVisionPaidCall } from "../cost/vision-gate.ts";
import type { ProviderCallBook } from "../cost/ledger.ts";
import type { WorkflowDeps } from "../workflows/run.ts";

export interface WorkflowVisionReviewRequest {
  checklist: ReturnType<typeof buildImageChecklist>;
  images: Buffer[];
  expressionId?: string;
  project: ProjectFixture;
  deliverableType: AssetRecord["deliverableType"];
  asset: Pick<AssetRecord, "assetId" | "deliverableType" | "width" | "height" | "mimeType" | "sha256" | "inputsHash" | "lineage" | "revision" | "entityCode">;
  references: ApprovedReference[];
  forbiddenText: string;
  referenceView?: string;
  aspectRatio?: string;
  referenceBytes: Array<{ assetId: string; bytes: Buffer; purpose: string }>;
}

function readQcSpentUsd(projectDir: string): number {
  const path = join(projectDir, "qc-spend.json");
  if (!existsSync(path)) return 0;
  const parsed = JSON.parse(readFileSync(path, "utf8")) as { spentAfterUsd?: number; priorSpendUsd?: number };
  return typeof parsed.spentAfterUsd === "number" ? parsed.spentAfterUsd : parsed.priorSpendUsd ?? 0;
}

function markSideInstruction(character: ProjectFixture["characters"][number] | undefined): string | undefined {
  if (!character?.marks.length) return undefined;
  const marks = character.marks.map((mark) => `${mark.description} on own-${mark.ownSide} ${mark.placement}`).join("; ");
  return `Character permanent marks (World Bible): ${marks}. For mark_side compare target to references; state screen-left/screen-right AND own-left/own-right; fail wrong-side; not_visible only with occlusion or framing reason.`;
}

function viewInstruction(view?: string): string | undefined {
  if (view === "back") return "This is a back view. Face-only checklist items are omitted. Judge hair and build continuity with Image 1.";
  if (view === "profile") return "This is a profile view. Judge only what is visible. For mark_side, inspect the eyebrow toward the camera and state screen-side and own-side.";
  if (view === "three_quarter") return "Three-quarter view: compare identity to Image 1 and inspect the own-right eyebrow scar if the turned face exposes it.";
  if (view === "front") return "Front view: compare identity to Image 1 and inspect the own-right eyebrow scar on screen-left.";
  return undefined;
}

function disconnectedAnswers(items: ReturnType<typeof semanticItems>): SemanticCollection["answers"] {
  return items.map((item) => ({
    item: item.item,
    answer: "not_visible" as const,
    evidence: `${SEMANTIC_UNAVAILABLE_EVIDENCE}, so this semantic check was not judged from the picture.`,
    confidence: 0,
  }));
}

function executionFailedAnswers(items: ReturnType<typeof semanticItems>, detail: string): SemanticCollection["answers"] {
  return items.map((item) => ({
    item: item.item,
    answer: "not_visible" as const,
    evidence: `${REVIEWER_EXECUTION_FAILED_EVIDENCE}: ${detail}`,
    confidence: 0,
  }));
}

/**
 * Paid Gemini vision QC for workflow persist(). Skips the network when unauthorized.
 */
export function createWorkflowVisionReviewer(
  store: FileAssetStore,
  projectId: string,
  options: { apiKey?: string; apiBase: string; authorized: boolean; visionModel: string; ledger?: ProviderCallBook; fetchImpl?: typeof fetch },
): NonNullable<WorkflowDeps["semanticReviewer"]> {
  return async (raw: WorkflowVisionReviewRequest): Promise<Pick<SemanticCollection, "runtimeReady" | "answers" | "instruction"> & { visionProviderCallId?: string }> => {
    const items = semanticItems(raw.checklist);
    const expressionSpec = raw.deliverableType === "expression_set" && raw.expressionId
      ? expressionSpecForReviewer(raw.project, raw.asset.entityCode ?? "", raw.expressionId)
      : null;
    const instruction = expressionSpec
      ? `Workflow vision QC for ${raw.asset.assetId}. Expression checklist v2_simple — answer only character_identity and requested_expression_present plus any technical items in the packet. Spec: ${JSON.stringify(expressionSpec)}. Do not require tears, brow shape, or mouth micro-details.`
      : `Workflow vision QC for ${raw.asset.assetId}.`;
    if (!options.apiKey || !options.authorized) {
      return { runtimeReady: false, instruction, answers: disconnectedAnswers(items) };
    }
    /** Paid Gemini path — never auto-selected; CLI requires EROS_ALLOW_PAID_VISION_QC and --confirm-paid. */
    const measured = measureImage(raw.images[0]!, raw.asset.mimeType);
    const technical = technicalChecks({ measured, aspectRatio: raw.aspectRatio ?? "3:4", sceneMean: null });
    const packet = buildIndependentPacket({
      asset: {
        assetId: raw.asset.assetId,
        deliverableType: raw.asset.deliverableType,
        width: raw.asset.width,
        height: raw.asset.height,
        mimeType: raw.asset.mimeType,
        sha256: raw.asset.sha256,
        inputsHash: raw.asset.inputsHash,
        lineage: raw.asset.lineage,
        revision: raw.asset.revision,
      },
      references: raw.references,
      checklist: raw.checklist,
      technical,
      images: [
        { label: raw.referenceView ? `reference-view-${raw.referenceView}-full` : `generated-${raw.deliverableType}`, mimeType: raw.asset.mimeType },
        ...raw.referenceBytes.map((reference) => ({ label: "approved-parent-design-image-1", mimeType: "image/png" as const })),
        { label: "screen-left-eyebrow-crop", mimeType: "image/png" },
        { label: "screen-right-eyebrow-crop", mimeType: "image/png" },
      ],
    });
    const payload = buildReviewerPayload({
      packet,
      forbiddenText: raw.forbiddenText,
      images: [
        {
          role: "target",
          label: raw.referenceView ? `${raw.referenceView.replaceAll("_", " ")} reference (full frame)` : `${raw.deliverableType} (full frame)`,
          assetId: raw.asset.assetId,
          mimeType: raw.asset.mimeType,
          bytes: raw.images[0]!,
        },
        ...raw.referenceBytes.map((reference) => ({
          role: "reference" as const,
          label: "approved parent design (Image 1 identity)",
          assetId: reference.assetId,
          mimeType: "image/png" as const,
          bytes: reference.bytes,
        })),
      ],
    });
    // Never fall back to the project's first character: a costume gets its wearer, a prop/location gets no card.
    const wearer = raw.project.costumes.find((entry) => entry.code === raw.asset.entityCode)?.characterCode;
    const character = raw.project.characters.find((entry) => entry.code === (wearer ?? raw.asset.entityCode));
    const request = prepareVisionRequest(payload, raw.forbiddenText, {
      characterCard: character ? characterCardSummary(character) : undefined,
      referenceView: raw.referenceView,
      viewInstruction: raw.deliverableType === "expression_set" ? undefined : viewInstruction(raw.referenceView),
      markSideInstruction: markSideInstruction(character),
      model: options.visionModel,
    });
    if (options.ledger) {
      const wrapped = await executeVisionPaidCall({
        book: options.ledger,
        request,
        context: {
          projectId,
          assetId: raw.asset.assetId,
          characterId: raw.asset.entityCode,
          attemptNo: raw.asset.revision,
          packetId: packet.packetId,
        },
        authorized: true,
        apiKey: options.apiKey,
        apiBase: options.apiBase,
        fetchImpl: options.fetchImpl,
      });
      const paidReview = wrapped.review;
      if (!paidReview.called) {
        return { runtimeReady: false, instruction, answers: disconnectedAnswers(items), visionProviderCallId: wrapped.callId };
      }
      if (paidReview.accepted !== true || !("answers" in paidReview) || !paidReview.answers) {
        const detail = "reason" in paidReview && typeof paidReview.reason === "string" ? paidReview.reason : "response rejected or malformed";
        return { runtimeReady: false, instruction, answers: executionFailedAnswers(items, detail), visionProviderCallId: wrapped.callId };
      }
      return {
        runtimeReady: true,
        visionProviderCallId: wrapped.callId,
        instruction: request.body.contents[0]!.parts.find((part) => "text" in part)?.text ?? instruction,
        answers: paidReview.answers.map((answer) => ({
          item: answer.item,
          answer: answer.answer,
          evidence: answer.evidence,
          confidence: answer.confidence ?? 0.9,
        })),
      };
    }
    const spentUsd = readQcSpentUsd(store.projectDir(projectId));
    const review = await executeVisionReview({
      request,
      authorized: true,
      spentUsd,
      apiKey: options.apiKey,
      apiBase: options.apiBase,
    });
    if (!review.called) {
      return { runtimeReady: false, instruction, answers: disconnectedAnswers(items) };
    }
    if (!review.accepted || !("answers" in review) || !review.answers) {
      const detail = "reason" in review && typeof review.reason === "string" ? review.reason : "response rejected or malformed";
      return { runtimeReady: false, instruction, answers: executionFailedAnswers(items, detail) };
    }
    return {
      runtimeReady: true,
      instruction: request.body.contents[0]!.parts.find((part) => "text" in part)?.text ?? instruction,
      answers: review.answers.map((answer) => ({
        item: answer.item,
        answer: answer.answer,
        evidence: answer.evidence,
        confidence: answer.confidence ?? 0.9,
      })),
    };
  };
}