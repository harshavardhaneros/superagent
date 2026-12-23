import type { AssetRecord, ProjectFixture } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import type { ApprovedReference } from "./checklist-v2.ts";
import { buildImageChecklist } from "./checklist-v2.ts";
import { LLAMA_MODEL, LLAMA_REVISION } from "./llama-runtime.ts";
import { collectSemanticAnswers, semanticItems, type SemanticCollection } from "./semantic-reviewer.ts";
import type { WorkflowVisionReviewRequest } from "./workflow-vision-reviewer.ts";

export const INDEPENDENT_REVIEWER_CONFIG_ID = `local_cpu_qwen3vl:${LLAMA_REVISION}`;

/** CPU Qwen3-VL independent reviewer for workflow persist(). Never calls paid APIs. */
export function createWorkflowIndependentReviewer(
  _store: FileAssetStore,
  _projectId: string,
): (input: WorkflowVisionReviewRequest) => Promise<Pick<SemanticCollection, "runtimeReady" | "answers" | "instruction">> {
  return async (raw: WorkflowVisionReviewRequest) => {
    const images: Buffer[] = [raw.images[0]!];
    for (const reference of raw.referenceBytes) {
      images.push(reference.bytes);
    }
    const useCrops = raw.deliverableType === "character_reference_sheet"
      || raw.deliverableType === "expression_set"
      || raw.deliverableType === "character_design";
    const collection = await collectSemanticAnswers({
      checklist: raw.checklist,
      images,
      forbiddenText: raw.forbiddenText,
      crops: useCrops,
    });
    const expressionSpec = raw.deliverableType === "expression_set" && raw.expressionId
      ? `Expression v2_simple — judge character_identity and requested_expression_present only.`
      : undefined;
    const instruction = expressionSpec
      ? `${expressionSpec} ${collection.instruction}`
      : collection.instruction || `Independent CPU reviewer for ${raw.asset.assetId} (${INDEPENDENT_REVIEWER_CONFIG_ID}, model ${LLAMA_MODEL}).`;
    return {
      runtimeReady: collection.runtimeReady,
      answers: collection.answers,
      instruction,
    };
  };
}

export function buildWorkflowChecklist(input: {
  project: ProjectFixture;
  asset: Pick<AssetRecord, "deliverableType" | "entityCode" | "view">;
  references: ApprovedReference[];
  expressionId?: string;
  referenceView?: string;
}) {
  return buildImageChecklist({
    deliverableType: input.asset.deliverableType,
    project: input.project,
    entityCode: input.asset.entityCode,
    expressionId: input.expressionId ?? input.asset.view,
    referenceView: input.referenceView,
    references: input.references,
  });
}

export function independentReviewerItemCount(checklist: ReturnType<typeof buildImageChecklist>): number {
  return semanticItems(checklist).length;
}