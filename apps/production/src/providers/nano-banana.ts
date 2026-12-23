import type { ImageRequest, ImageResponse, ImageSize } from "../schemas.ts";
import { patternedPng } from "../image/png.ts";

export type ProviderErrorCode =
  | "not_configured"
  | "auth"
  | "bad_request"
  | "safety_refusal"
  | "rate_limit"
  | "timeout"
  | "no_image"
  | "reference_limit"
  | "provider"
  | "paid_call_blocked";

export class ProviderError extends Error {
  readonly code: ProviderErrorCode;
  readonly details: Record<string, unknown>;
  constructor(code: ProviderErrorCode, message: string, details: Record<string, unknown> = {}) {
    super(message);
    this.name = "ProviderError";
    this.code = code;
    this.details = details;
  }
}

export interface ImageProvider {
  readonly id: "nano-banana";
  readonly modelId: string;
  readonly mock: boolean;
  generate(request: ImageRequest): Promise<ImageResponse>;
}

export interface NanoBananaLimits {
  maxReferences: number;
  /** Character-resemblance guidance from the docs. Exceeding it is a hard refusal, not a silent drop. */
  maxCharacterReferences: number;
}

const SAFETY = new Set([
  "SAFETY",
  "IMAGE_SAFETY",
  "PROHIBITED_CONTENT",
  "IMAGE_PROHIBITED_CONTENT",
  "BLOCKLIST",
  "SPII",
  "RECITATION",
  "IMAGE_RECITATION",
]);

/** Limits recorded from Google's image-generation page on 2026-12-14. */
export function limitsForModel(modelId: string): NanoBananaLimits {
  if (modelId === "gemini-2.5-flash-image") return { maxReferences: 3, maxCharacterReferences: 3 };
  if (modelId === "gemini-3.1-flash-lite-image") return { maxReferences: 1, maxCharacterReferences: 1 };
  if (modelId === "gemini-3-pro-image") return { maxReferences: 14, maxCharacterReferences: 5 };
  return { maxReferences: 14, maxCharacterReferences: 4 };
}

export function assertReferencesFit(modelId: string, request: ImageRequest): void {
  const limits = limitsForModel(modelId);
  if (request.references.length > limits.maxReferences) {
    throw new ProviderError(
      "reference_limit",
      `${modelId} accepts ${limits.maxReferences} reference images. This request has ${request.references.length}. None were sent.`,
      {
        omittedAssetIds: request.references.map((ref) => ref.assetId),
        maxReferences: limits.maxReferences,
      },
    );
  }
  const characterRefs = request.references.filter((ref) => ref.role === "character_identity" || ref.role === "expression_face");
  if (characterRefs.length > limits.maxCharacterReferences) {
    throw new ProviderError(
      "reference_limit",
      `${modelId} keeps character resemblance for up to ${limits.maxCharacterReferences} character references. This request has ${characterRefs.length}. None were sent.`,
      { omittedAssetIds: characterRefs.map((ref) => ref.assetId) },
    );
  }
}

interface ImageBlock {
  data: string;
  mime: string;
}

export interface NormalizedUsage {
  inputTextTokens: number | null;
  outputTextTokens: number | null;
  inputImageTokens: number | null;
  outputImageTokens: number | null;
  thinkingTokens: number | null;
  otherTokens: number | null;
  totalTokens: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  modelVersion: string | null;
  finishReason: string | null;
  /** actual = present on the provider payload. unavailable = the payload did not include it. */
  availability: Record<string, "actual" | "unavailable">;
  raw: Record<string, unknown>;
}

export interface ParsedInteraction {
  images: ImageBlock[];
  text: string;
  requestId?: string;
  usage: NormalizedUsage;
  safetyReason?: string;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : undefined;
}

function imageFromBlock(block: Record<string, unknown>): ImageBlock | undefined {
  const type = String(block.type ?? "");
  if (type !== "image" && !block.data && !block.inline_data && !block.inlineData) return undefined;
  const inline = asRecord(block.inline_data) ?? asRecord(block.inlineData);
  const data = typeof block.data === "string" ? block.data : typeof inline?.data === "string" ? inline.data : undefined;
  if (!data) return undefined;
  const mime =
    (typeof block.mime_type === "string" && block.mime_type) ||
    (typeof block.mimeType === "string" && block.mimeType) ||
    (typeof inline?.mime_type === "string" && inline.mime_type) ||
    (typeof inline?.mimeType === "string" && inline.mimeType) ||
    "image/png";
  if (block.thought === true) return undefined;
  return { data, mime };
}

/** Parses an Interactions API JSON body. Thought images are ignored; the last model image is the deliverable. */
export function parseInteractionBody(body: unknown): ParsedInteraction {
  const root = asRecord(body) ?? {};
  const safety = new Set<string>();
  const promptFeedback = asRecord(root.promptFeedback) ?? asRecord(root.prompt_feedback);
  const blockReason = promptFeedback?.blockReason ?? promptFeedback?.block_reason;
  if (typeof blockReason === "string" && SAFETY.has(blockReason)) safety.add(blockReason);

  const images: ImageBlock[] = [];
  const texts: string[] = [];
  const outputImage = asRecord(root.output_image) ?? asRecord(root.outputImage);
  if (outputImage) {
    const parsed = imageFromBlock({ type: "image", ...outputImage });
    if (parsed) images.push(parsed);
  }
  const steps = Array.isArray(root.steps) ? root.steps : [];
  for (const step of steps) {
    const record = asRecord(step);
    if (!record || record.type === "thought") continue;
    const content = Array.isArray(record.content) ? record.content : [];
    for (const block of content) {
      const item = asRecord(block);
      if (!item) continue;
      if (item.type === "text" && typeof item.text === "string") texts.push(item.text);
      const image = imageFromBlock(item);
      if (image) images.push(image);
    }
    const finish = record.finishReason ?? record.finish_reason;
    if (typeof finish === "string" && SAFETY.has(finish)) safety.add(finish);
  }
  const usageRecord = asRecord(root.usage) ?? asRecord(root.usageMetadata) ?? asRecord(root.usage_metadata);
  return {
    images,
    text: texts.join("\n").trim(),
    requestId: typeof root.id === "string" ? root.id : undefined,
    usage: {
      ...normalizeUsage(usageRecord),
      modelVersion: typeof root.modelVersion === "string" ? root.modelVersion : typeof root.model_version === "string" ? root.model_version : null,
      finishReason: typeof root.finishReason === "string" ? root.finishReason : typeof root.finish_reason === "string" ? root.finish_reason : null,
    },
    safetyReason: safety.size ? [...safety][0] : undefined,
  };
}

function modalityCount(details: unknown, modality: string): number | null {
  if (!Array.isArray(details)) return null;
  let total = 0;
  let found = false;
  for (const entry of details) {
    const record = asRecord(entry);
    if (!record) continue;
    const name = String(record.modality ?? "").toUpperCase();
    const count = numberish(record.tokenCount ?? record.token_count ?? record.tokens);
    if (name === modality && count !== undefined) {
      total += count;
      found = true;
    }
  }
  return found ? total : null;
}

function field(availability: Record<string, "actual" | "unavailable">, key: string, value: number | null): number | null {
  availability[key] = value === null ? "unavailable" : "actual";
  return value;
}

/** Maps only fields the payload actually contains. Missing metrics stay null. */
export function normalizeUsage(usageRecord: Record<string, unknown> | undefined): NormalizedUsage {
  const availability: Record<string, "actual" | "unavailable"> = {};
  const promptDetails = usageRecord?.promptTokensDetails ?? usageRecord?.prompt_tokens_details ?? usageRecord?.input_tokens_by_modality;
  const outputDetails = usageRecord?.candidatesTokensDetails ?? usageRecord?.candidates_tokens_details ?? usageRecord?.output_tokens_by_modality;
  const inputText = modalityCount(promptDetails, "TEXT");
  const inputImage = modalityCount(promptDetails, "IMAGE");
  const outputText = modalityCount(outputDetails, "TEXT");
  const outputImage = modalityCount(outputDetails, "IMAGE");
  const inputTokens = numberish(usageRecord?.input_tokens ?? usageRecord?.inputTokens ?? usageRecord?.promptTokenCount ?? usageRecord?.total_input_tokens) ?? null;
  const outputTokens = numberish(usageRecord?.output_tokens ?? usageRecord?.outputTokens ?? usageRecord?.candidatesTokenCount ?? usageRecord?.total_output_tokens) ?? null;
  const thinking = numberish(usageRecord?.thoughtsTokenCount ?? usageRecord?.thoughts_token_count ?? usageRecord?.total_thought_tokens) ?? null;
  const total = numberish(usageRecord?.total_tokens ?? usageRecord?.totalTokens ?? usageRecord?.totalTokenCount) ?? null;
  const other = modalityCount(outputDetails, "VIDEO") ?? modalityCount(promptDetails, "VIDEO");
  return {
    inputTextTokens: field(availability, "input_text_tokens", inputText),
    outputTextTokens: field(availability, "output_text_tokens", outputText),
    inputImageTokens: field(availability, "input_image_tokens", inputImage),
    outputImageTokens: field(availability, "output_image_tokens", outputImage),
    thinkingTokens: field(availability, "thinking_tokens", thinking),
    otherTokens: field(availability, "other_tokens", other),
    totalTokens: field(availability, "total_tokens", total),
    inputTokens: field(availability, "input_tokens", inputTokens),
    outputTokens: field(availability, "output_tokens", outputTokens),
    modelVersion: null,
    finishReason: null,
    availability,
    raw: scrubUsage(usageRecord ?? {}),
  };
}

function scrubUsage(value: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (/key|authorization|secret|token$/i.test(key) && typeof item === "string") continue;
    if (Array.isArray(item)) out[key] = item;
    else if (item && typeof item === "object") out[key] = scrubUsage(item as Record<string, unknown>);
    else out[key] = item;
  }
  return out;
}

function mockFrame(aspectRatio: string): [number, number] {
  const table: Record<string, [number, number]> = {
    "1:1": [96, 96],
    "3:4": [96, 128],
    "4:3": [128, 96],
    "16:9": [160, 90],
    "9:16": [90, 160],
  };
  return table[aspectRatio] ?? [96, 128];
}

function numberish(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function normalizeProviderFailure(status: number, body: unknown): ProviderError {
  const root = asRecord(body) ?? {};
  const error = asRecord(root.error) ?? {};
  const message = typeof error.message === "string" ? error.message : `Nano Banana returned HTTP ${status}.`;
  const statusText = typeof error.status === "string" ? error.status : "";
  const reason = typeof asRecord(Array.isArray(error.details) ? error.details[0] : undefined)?.reason === "string"
    ? String(asRecord(Array.isArray(error.details) ? error.details[0] : undefined)?.reason)
    : "";
  if (status === 401 || status === 403 || reason === "API_KEY_INVALID" || statusText === "UNAUTHENTICATED" || statusText === "PERMISSION_DENIED") {
    return new ProviderError("auth", message, { status, statusText });
  }
  if (status === 429 || statusText === "RESOURCE_EXHAUSTED") {
    return new ProviderError("rate_limit", message, { status });
  }
  if (SAFETY.has(statusText) || SAFETY.has(reason) || /safety|prohibited/i.test(message)) {
    return new ProviderError("safety_refusal", message, { status, statusText });
  }
  if (status >= 400 && status < 500) return new ProviderError("bad_request", message, { status, statusText });
  return new ProviderError("provider", message, { status, statusText });
}

export interface NanoBananaClientOptions {
  modelId: string;
  apiKey: string;
  apiBase: string;
  apiVersion: string;
  timeoutMs: number;
  allowPaid: boolean;
  confirmPaid: boolean;
  estimateUsd: number;
  imageSize: ImageSize;
  fetchImpl?: typeof fetch;
  maxRateLimitRetries?: number;
}

export class NanoBananaClient implements ImageProvider {
  readonly id = "nano-banana" as const;
  readonly mock = false;
  readonly modelId: string;
  readonly options: NanoBananaClientOptions;
  constructor(options: NanoBananaClientOptions) {
    if (!options.apiKey.trim()) throw new ProviderError("not_configured", "NANO_BANANA_API_KEY is not set.");
    this.modelId = options.modelId;
    this.options = options;
  }

  async generate(request: ImageRequest): Promise<ImageResponse> {
    if (!this.options.allowPaid || !this.options.confirmPaid) {
      throw new ProviderError(
        "paid_call_blocked",
        "Paid Nano Banana calls are blocked. Set NANO_BANANA_ALLOW_PAID=true and pass --confirm-paid after you approve the spend.",
      );
    }
    assertReferencesFit(this.modelId, request);
    const input = [
      { type: "text", text: request.prompt },
      ...request.references.map((ref) => ({
        type: "image",
        data: ref.bytes.toString("base64"),
        mime_type: ref.mimeType,
      })),
    ];
    const payload = {
      model: this.modelId,
      store: false,
      input,
      response_format: {
        type: "image",
        mime_type: request.mimeType,
        aspect_ratio: request.aspectRatio,
        image_size: request.imageSize,
      },
      generation_config: { thinking_level: "medium" },
    };
    const url = `${this.options.apiBase}/${this.options.apiVersion}/interactions`;
    let response: Response;
    try {
      response = await (this.options.fetchImpl ?? fetch)(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": this.options.apiKey,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(this.options.timeoutMs),
      });
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      if (name === "TimeoutError" || name === "AbortError") {
        throw new ProviderError("timeout", `Nano Banana timed out after ${this.options.timeoutMs}ms. The call is not retried.`);
      }
      throw new ProviderError("provider", error instanceof Error ? error.message : "Nano Banana request failed.");
    }
    const text = await response.text();
    let body: unknown = {};
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = { error: { message: text.slice(0, 500), status: "UNPARSEABLE" } };
      }
    }
    if (!response.ok) throw normalizeProviderFailure(response.status, body);
    const parsed = parseInteractionBody(body);
    if (parsed.safetyReason) throw new ProviderError("safety_refusal", `Nano Banana refused the image (${parsed.safetyReason}).`, { reason: parsed.safetyReason });
    if (!parsed.images.length) throw new ProviderError("no_image", "Nano Banana returned no image.", { requestId: parsed.requestId, text: parsed.text });
    const frames = parsed.images.map((image) => ({ mimeType: image.mime, bytes: Buffer.from(image.data, "base64") }));
    const image = frames.at(-1)!;
    return {
      modelId: this.modelId,
      mimeType: image.mimeType,
      bytes: image.bytes,
      frames,
      providerRequestId: parsed.requestId,
      text: parsed.text || undefined,
      usage: {
        inputTokens: parsed.usage.inputTokens ?? undefined,
        outputTokens: parsed.usage.outputTokens ?? undefined,
        detail: parsed.usage,
      },
      referenceAssetIds: request.references.map((ref) => ref.assetId),
    };
  }
}

export class MockNanoBanana implements ImageProvider {
  readonly id = "nano-banana" as const;
  readonly mock = true;
  readonly calls: ImageRequest[] = [];
  readonly modelId: string;
  readonly failTimes: ProviderErrorCode[];
  constructor(modelId: string, failTimes: ProviderErrorCode[] = []) {
    this.modelId = modelId;
    this.failTimes = failTimes;
  }

  async generate(request: ImageRequest): Promise<ImageResponse> {
    assertReferencesFit(this.modelId, request);
    this.calls.push(request);
    const failure = this.failTimes.shift();
    if (failure === "safety_refusal") throw new ProviderError("safety_refusal", "Mock safety refusal.");
    if (failure === "no_image") throw new ProviderError("no_image", "Mock response contained no image.");
    if (failure === "rate_limit") throw new ProviderError("rate_limit", "Mock rate limit.");
    if (failure === "timeout") throw new ProviderError("timeout", "Mock timeout.");
    const seed = this.calls.length;
    const [width, height] = mockFrame(request.aspectRatio);
    const bytes = patternedPng(width, height, seed);
    return {
      modelId: this.modelId,
      mimeType: "image/png",
      bytes,
      frames: [{ mimeType: "image/png", bytes }],
      providerRequestId: `mock_${seed}`,
      usage: { outputTokens: 1120, estimatedUsd: 0 },
      referenceAssetIds: request.references.map((ref) => ref.assetId),
    };
  }
}
