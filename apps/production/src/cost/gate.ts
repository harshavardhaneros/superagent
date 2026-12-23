import { createHash } from "node:crypto";
import type { ImageRequest, ImageResponse } from "../schemas.ts";
import type { ImageProvider } from "../providers/nano-banana.ts";
import { ProviderError, type NormalizedUsage } from "../providers/nano-banana.ts";
import { ProviderCallBook, type ReserveInput } from "./ledger.ts";
import { costFromActualUsage, quoteImageCall, type PricingCatalog } from "./pricing.ts";

export interface PaidCallContext {
  projectId: string;
  workflowName: string;
  workflowStep: string;
  targetKind: string;
  targetId: string;
  attemptNo: number;
  characterId?: string;
  sceneId?: string;
  promptText: string;
}

function asUsage(response: ImageResponse): NormalizedUsage | undefined {
  const detail = response.usage?.detail;
  if (!detail || typeof detail !== "object") return undefined;
  return detail as NormalizedUsage;
}

export async function executePaidCall(input: {
  book: ProviderCallBook;
  provider: ImageProvider;
  catalog: PricingCatalog;
  request: ImageRequest;
  context: PaidCallContext;
}): Promise<{ response: ImageResponse; callId: string }> {
  await input.book.quarantineUnresolved();
  const quote = quoteImageCall({
    catalog: input.catalog,
    modelId: input.provider.modelId,
    imageSize: input.request.imageSize,
    referenceImageCount: input.request.references.length,
  });
  const reserveInput: ReserveInput = {
    projectId: input.context.projectId,
    workflowName: input.context.workflowName,
    workflowStep: input.context.workflowStep,
    characterId: input.context.characterId,
    sceneId: input.context.sceneId,
    modelId: input.provider.modelId,
    targetKind: input.context.targetKind,
    targetId: input.context.targetId,
    attemptNo: input.context.attemptNo,
    promptHash: createHash("sha256").update(input.context.promptText).digest("hex"),
    resolution: input.request.imageSize,
    referenceImageCount: input.request.references.length,
    quote,
  };
  const reserved = await input.book.reserve(reserveInput);
  await input.book.markSubmitting(reserved.id);
  await input.book.markSubmitted(reserved.id);
  try {
    const response = await input.provider.generate(input.request);
    const usage = asUsage(response);
    const actual = costFromActualUsage({
      catalog: input.catalog,
      modelId: input.provider.modelId,
      outputImageTokens: usage?.outputImageTokens ?? null,
      outputTextTokens: usage?.outputTextTokens ?? null,
      thinkingTokens: usage?.thinkingTokens ?? null,
      inputTokens: usage?.inputTokens ?? null,
      inputImageTokens: usage?.inputImageTokens ?? null,
      inputTextTokens: usage?.inputTextTokens ?? null,
    });
    await input.book.settleSuccess(reserved.id, {
      requestId: response.providerRequestId,
      costStatus: actual.costStatus,
      actualFinalUsd: actual.finalUsd,
      costParts: actual.parts,
      modelVersion: usage?.modelVersion ?? null,
      finishReason: usage?.finishReason ?? null,
      httpStatus: 200,
      note: actual.note,
      usage: {
        inputTextTokens: usage?.inputTextTokens ?? null,
        outputTextTokens: usage?.outputTextTokens ?? null,
        inputImageTokens: usage?.availability.input_image_tokens === "actual" ? usage.inputImageTokens : null,
        outputImageTokens: usage?.availability.output_image_tokens === "actual" ? usage.outputImageTokens : null,
        thinkingTokens: usage?.thinkingTokens ?? null,
        otherTokens: usage?.otherTokens ?? null,
        totalTokens: usage?.totalTokens ?? null,
        generatedImageCount: 1,
        availability: {
          output_image_tokens: usage?.availability.output_image_tokens ?? "unavailable",
          input_image_tokens: usage?.availability.input_image_tokens ?? "unavailable",
          input_text_tokens: usage?.availability.input_text_tokens ?? "unavailable",
          thinking_tokens: usage?.availability.thinking_tokens ?? "unavailable",
          total_tokens: usage?.availability.total_tokens ?? "unavailable",
        },
        raw: usage?.raw ?? null,
      },
    });
    return { response: { ...response, providerCallId: reserved.id }, callId: reserved.id };
  } catch (error) {
    const code = error instanceof ProviderError ? error.code : "provider";
    const message = error instanceof Error ? error.message : "Provider call failed.";
    const state = code === "timeout" || code === "provider" || code === "safety_refusal" || code === "no_image" ? "needs_reconcile" : "failed_unbilled";
    await input.book.settleFailure(reserved.id, { state, category: code, message });
    throw error;
  }
}
