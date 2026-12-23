import { createHash } from "node:crypto";
import type { PreparedVisionRequest } from "../qc/gemini-reviewer.ts";
import { executeVisionReview } from "../qc/gemini-reviewer.ts";
import { applyBps, formatUsd, parseUsd } from "../money.ts";
import type { ProviderCallBook } from "./ledger.ts";
import type { TokenQuote } from "./pricing.ts";

export interface VisionPaidCallContext {
  projectId: string;
  assetId: string;
  characterId?: string;
  attemptNo: number;
  packetId: string;
}

function visionQuoteToken(request: PreparedVisionRequest): TokenQuote {
  const estimated = parseUsd(request.quote.usd.toFixed(8));
  const reserve = applyBps(estimated, 10_000n);
  return {
    available: true,
    verified: true,
    currency: "USD",
    billingUnit: "tokens",
    billingQuantity: request.quote.inputTokens + request.quote.outputTokens,
    imageOutputTokens: null,
    inputImageTokens: request.quote.imageTokens,
    inputImageTokenKind: "documented_default",
    textInputTokens: null,
    thinkingTokens: null,
    estimatedUsd: formatUsd(estimated),
    contingencyUsd: formatUsd(reserve - estimated),
    reserveUsd: formatUsd(reserve),
    accountDiscount: "0",
    unavailable: [],
    pricingVersion: `vision-${request.model}`,
  };
}

/**
 * Reserves ledger budget, runs one Gemini vision QC call, settles once. Ambiguous responses are not retried.
 */
export async function executeVisionPaidCall(input: {
  book: ProviderCallBook;
  request: PreparedVisionRequest;
  context: VisionPaidCallContext;
  authorized: boolean;
  apiKey?: string;
  apiBase?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  onRawBody?: (bodyText: string) => void;
}): Promise<{ callId: string; review: Awaited<ReturnType<typeof executeVisionReview>> }> {
  await input.book.quarantineUnresolved();
  const quote = visionQuoteToken(input.request);
  const promptHash = createHash("sha256").update(`${input.context.packetId}:${input.context.assetId}:${input.context.attemptNo}`).digest("hex");
  const reserved = await input.book.reserve({
    projectId: input.context.projectId,
    workflowName: "independent-qc",
    workflowStep: "vision_qc",
    provider: "gemini-vision",
    assetId: input.context.assetId,
    characterId: input.context.characterId,
    modelId: input.request.model,
    targetKind: "asset",
    targetId: input.context.assetId,
    attemptNo: input.context.attemptNo,
    promptHash,
    resolution: "vision",
    referenceImageCount: input.request.quote.imageCount,
    quote,
  });
  await input.book.markSubmitting(reserved.id);
  await input.book.markSubmitted(reserved.id);
  try {
    const review = await executeVisionReview({
      request: input.request,
      authorized: input.authorized,
      spentUsd: 0,
      apiKey: input.apiKey,
      apiBase: input.apiBase,
      fetchImpl: input.fetchImpl,
      timeoutMs: input.timeoutMs,
      onRawBody: input.onRawBody,
    });
    if (!review.called) {
      await input.book.settleFailure(reserved.id, { state: "failed_unbilled", category: "vision_skipped", message: review.reason });
      return { callId: reserved.id, review };
    }
    const usage = review.usage;
    const hasUsage = usage.promptTokenCount != null && (usage.candidatesTokenCount != null || usage.thoughtsTokenCount != null);
    if (!("accepted" in review) || review.accepted !== true) {
      const reason = "reason" in review && typeof review.reason === "string" ? review.reason : "Vision QC response was not accepted.";
      await input.book.settleFailure(reserved.id, {
        state: "needs_reconcile",
        category: "ambiguous_response",
        message: reason,
      });
      return { callId: reserved.id, review };
    }
    await input.book.settleSuccess(reserved.id, {
      requestId: undefined,
      costStatus: hasUsage && review.costUsd != null ? "usage_calculated" : "pending_reconciliation",
      actualFinalUsd: review.costUsd != null ? formatUsd(parseUsd(review.costUsd.toFixed(8))) : null,
      modelVersion: review.modelVersion ?? null,
      finishReason: review.finishReason,
      httpStatus: 200,
      note: hasUsage ? "Gemini vision QC" : "Vision usage incomplete; pending reconciliation.",
      usage: {
        inputTextTokens: usage.promptTokenCount ?? null,
        outputTextTokens: usage.candidatesTokenCount != null || usage.thoughtsTokenCount != null
          ? (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0)
          : null,
        inputImageTokens: input.request.quote.imageTokens,
        outputImageTokens: null,
        thinkingTokens: usage.thoughtsTokenCount ?? null,
        otherTokens: null,
        totalTokens: usage.totalTokenCount ?? null,
        generatedImageCount: 0,
        availability: {
          output_image_tokens: "unavailable",
          input_image_tokens: "estimated",
          input_text_tokens: hasUsage ? "actual" : "unavailable",
          thinking_tokens: usage.thoughtsTokenCount != null ? "actual" : "unavailable",
          total_tokens: usage.totalTokenCount != null ? "actual" : "unavailable",
        },
        raw: { ...usage },
      },
    });
    return { callId: reserved.id, review };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Vision QC failed.";
    const state = message.includes("timed out") || message.includes("not retried") ? "needs_reconcile" : "failed_unbilled";
    await input.book.settleFailure(reserved.id, { state, category: "vision_error", message });
    throw error;
  }
}