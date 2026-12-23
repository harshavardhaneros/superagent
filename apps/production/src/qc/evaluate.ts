import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { EXPRESSION_TARGET, expressionQcItems } from "../prompts/recipes.ts";
import { builtPromptSchema, type AssetRecord, type QcReport } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { buildIndependentPacket, type IndependentQcPacket } from "./independent.ts";
import { getQcPacket, serializeReviewerRequest, type ReviewerPacket } from "./packet.ts";
import { localVisualInspector } from "./local-visual.ts";
import { controlledRepairStep } from "./repair.ts";
import { technicalChecks } from "./technical-v2.ts";
import { measureImage, reviewImage, type VisualAnswer } from "./review.ts";
import { probeOllamaVision, unavailableSemanticInspector, type SemanticAvailability } from "./semantic.ts";

const EXPRESSION_LABEL: Record<string, string> = {
  neutral: "neutral",
  noticing: "just noticed",
  looking_down: "looking down",
};

export interface StoredQcEvaluation {
  assetId: string;
  reviewer: "qc-reviewer" | "image-qc-reviewer";
  semanticModel: string | null;
  semanticAvailable: boolean;
  pixelSupportModel: "local-pixel-qc";
  pixelSupportUsedForVerdict: false;
  paidCalls: 0;
  sawGenerationPrompt: false;
  approvalState: AssetRecord["approval"]["state"];
  previousQcStatus: AssetRecord["qcStatus"];
  approvalUnchanged: true;
  assetRecordUnchanged: true;
  referenceAssetIds: string[];
  faceCrops: ReviewerPacket["faceCrops"];
  verdict: QcReport["verdict"];
  recommendation: "accept" | "repair" | "reject" | "needs_person";
  repairPlan: { action: string; reason: string; callProvider: false; executed: false };
  independentPacket: IndependentQcPacket;
  semanticAvailability: SemanticAvailability;
  report: QcReport;
  pixelSupport: VisualAnswer[];
}

/** Re-reads stored PNGs. Semantic QC runs only when a vision model is actually available. */
export async function evaluateStoredExpressions(
  store: FileAssetStore,
  projectId: string,
  assetIds: string[],
  referenceIds: string[],
  fetchImpl: typeof fetch = fetch,
): Promise<StoredQcEvaluation[]> {
  const availability = await probeOllamaVision(fetchImpl);
  const references = referenceIds.map((assetId) => {
    const asset = store.getAsset(projectId, assetId);
    const view = asset.view ?? "reference";
    return { assetId, bytes: store.readBytes(asset), purpose: `the approved ${view} view on the character sheet`, mimeType: asset.mimeType };
  });
  const evaluations = assetIds.map((assetId) => evaluateOne(store, projectId, assetId, references, availability));
  const dir = join(store.projectDir(projectId), "qc-evaluations");
  mkdirSync(dir, { recursive: true });
  for (const evaluation of evaluations) {
    writeFileSync(join(dir, `${evaluation.assetId}.offline.json`), JSON.stringify(evaluation, null, 2));
  }
  return evaluations;
}

function evaluateOne(
  store: FileAssetStore,
  projectId: string,
  assetId: string,
  references: Array<{ assetId: string; bytes: Buffer; purpose: string; mimeType: string }>,
  availability: SemanticAvailability,
): StoredQcEvaluation {
  const asset = store.getAsset(projectId, assetId);
  const before = JSON.stringify(asset);
  const label = EXPRESSION_LABEL[asset.view ?? ""] ?? asset.view ?? "neutral";
  const generationPrompt = readGenerationPrompt(asset);
  const prompt = builtPromptSchema.parse({
    recipeId: "expression_set",
    recipeVersion: asset.promptVersion,
    text: generationPrompt,
    aspectRatio: "3:4",
    imageSize: "1K",
    references: references.map((reference, index) => ({ index: index + 1, assetId: reference.assetId, role: "character_identity" as const, purpose: reference.purpose })),
    mustChange: [`Show a clear ${label} expression.`],
    mustRemain: ["The approved character sheet."],
    qcItems: expressionQcItems(label),
  });
  const bytes = store.readBytes(asset);
  const measured = measureImage(bytes, asset.mimeType);
  const technical = reviewImage({ assetId, measured, prompt, visual: [], references });
  const pixelSupport = localVisualInspector({ image: measured, bytes, references, items: prompt.qcItems });
  const semantic = unavailableSemanticInspector({ image: measured, bytes, references, items: prompt.qcItems });
  if (availability.available) {
    availability.reason = `${availability.model} is installed, but this evaluation is not authorized to send images. No review request was made.`;
    availability.available = false;
  }
  const report = reviewImage({ assetId, measured, prompt, visual: semantic, references });
  const request = getQcPacket({
    checklist: prompt.qcItems.map((item) => ({
      ...item,
      criterion: item.item.startsWith("expression_") ? EXPRESSION_TARGET[label] : undefined,
    })),
    images: [
      { label: `generated-${label}`, mimeType: asset.mimeType, bytes },
      ...references.map((reference) => ({ label: reference.purpose, mimeType: reference.mimeType, bytes: reference.bytes })),
    ],
    technicalResults: technical.answers.filter((answer) => answer.source === "deterministic").map((answer) => ({ item: answer.item, answer: answer.answer, evidence: answer.evidence })),
    targetCriteria: [EXPRESSION_TARGET[label] ?? label],
  });
  const serialized = serializeReviewerRequest(request);
  if (serialized.includes(generationPrompt)) {
    throw new Error("The reviewer request contains the generation prompt.");
  }
  const independentPacket = buildIndependentPacket({
    asset: {
      assetId: asset.assetId,
      deliverableType: asset.deliverableType,
      width: asset.width,
      height: asset.height,
      mimeType: asset.mimeType,
      sha256: asset.sha256,
      inputsHash: asset.inputsHash,
      lineage: asset.lineage,
      revision: asset.revision,
    },
    references: references.map((reference) => {
      const stored = store.getAsset(projectId, reference.assetId);
      return {
        assetId: stored.assetId,
        role: "character_identity",
        sha256: stored.sha256,
        deliverableType: stored.deliverableType,
        view: stored.view,
        approved: stored.approval.state === "approved" && stored.lineage === "current",
        lineage: stored.lineage,
      };
    }),
    checklist: prompt.qcItems.map((entry) => ({
      item: entry.item,
      description: entry.item,
      expected: entry.item.startsWith("expression_") ? (EXPRESSION_TARGET[label] ?? label) : entry.item,
      source: "approved project facts",
      mustPass: entry.mustPass,
      checkable: true,
      kind: entry.kind,
      referenceAssetIds: references.map((reference) => reference.assetId),
    })),
    technical: technicalChecks({ measured, aspectRatio: "3:4" }),
    images: request.packet.images,
  });
  if (JSON.stringify(independentPacket).includes(generationPrompt)) {
    throw new Error("The independent QC packet contains the generation prompt.");
  }
  const plan = controlledRepairStep({
    verdict: report.verdict === "needs_person" ? "fail" : report.verdict,
    completedAttempts: 1,
    maxAttempts: 4,
    sameRequestRepeated: false,
    promptRevised: false,
    editConfigured: false,
    alternativeModelConfigured: false,
    responseLost: false,
    executionAuthorized: false,
  });
  const evaluation: StoredQcEvaluation = {
    assetId,
    reviewer: "qc-reviewer",
    semanticModel: null,
    semanticAvailable: false,
    pixelSupportModel: "local-pixel-qc",
    pixelSupportUsedForVerdict: false,
    paidCalls: 0,
    sawGenerationPrompt: false,
    approvalState: asset.approval.state,
    previousQcStatus: asset.qcStatus,
    approvalUnchanged: true,
    assetRecordUnchanged: true,
    referenceAssetIds: references.map((reference) => reference.assetId),
    faceCrops: request.packet.faceCrops,
    verdict: report.verdict,
    recommendation: recommendationFor(report),
    repairPlan: { action: plan.action, reason: plan.reason, callProvider: false, executed: false },
    independentPacket,
    semanticAvailability: availability,
    report,
    pixelSupport,
  };
  if (JSON.stringify(store.getAsset(projectId, assetId)) !== before) {
    throw new Error(`Evaluation changed asset ${assetId}.`);
  }
  return evaluation;
}

function readGenerationPrompt(asset: AssetRecord): string {
  const path = join(dirname(asset.filePath), "prompt.txt");
  const text = readFileSync(path, "utf8").trim();
  if (text.length < 40) throw new Error(`Stored prompt for ${asset.assetId} is too short to isolate.`);
  return text;
}

function recommendationFor(report: QcReport): StoredQcEvaluation["recommendation"] {
  if (report.verdict === "pass") return "accept";
  if (report.workflowState === "needs_person" || report.verdict === "needs_person") return "needs_person";
  const identityFailed = report.answers.some((item) => item.mustPass && item.answer === "fail" && (item.item === "identity_matches_reference" || item.item === "mark_side" || item.item === "person_count"));
  return identityFailed ? "reject" : "repair";
}
