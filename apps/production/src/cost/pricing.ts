import { readFileSync } from "node:fs";
import type { ImageSize } from "../schemas.ts";
import { applyBps, discountBps, formatUsd, parseUsd } from "../money.ts";

export interface PricingRecord {
  pricingVersion: string;
  provider: string;
  modelId: string;
  modelVersion: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  verified: boolean;
  verificationDate: string;
  sourceUrls: string[];
  accountDiscount: string;
  billingUnit: string;
  inputUsdPerMillionTokens: string;
  textOutputUsdPerMillionTokens: string;
  imageOutputUsdPerMillionTokens: string;
  outputImageTokensBySize: Record<ImageSize, number>;
  inputImageTokensPerImageDefault: number;
  inputImageTokenNote: string;
  notes: string;
  billingMode?: "standard" | "batch";
  retrievedOn?: string;
}

export interface PricingCatalog {
  currency: "USD";
  records: PricingRecord[];
}

export function loadPricingCatalog(path = "data/pricing/gemini-image.json"): PricingCatalog {
  return JSON.parse(readFileSync(path, "utf8")) as PricingCatalog;
}

export function activePrice(catalog: PricingCatalog, modelId: string, at: string): PricingRecord | undefined {
  return catalog.records
    .filter((record) => record.modelId === modelId && record.effectiveFrom <= at && (record.effectiveTo === null || record.effectiveTo > at))
    .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : -1))[0];
}

export interface TokenQuote {
  available: boolean;
  verified: boolean;
  reason?: string;
  pricingVersion?: string;
  currency: "USD";
  billingUnit: string;
  billingQuantity: number | null;
  imageOutputTokens: number | null;
  inputImageTokens: number | null;
  inputImageTokenKind: "documented_default" | "unavailable";
  textInputTokens: null;
  thinkingTokens: null;
  estimatedUsd: string | null;
  contingencyUsd: string | null;
  reserveUsd: string | null;
  accountDiscount: string;
  unavailable: string[];
}

const PER_MILLION = 1_000_000n;

function perToken(usdPerMillion: string): bigint {
  return parseUsd(usdPerMillion) / PER_MILLION;
}

export function quoteImageCall(input: {
  catalog: PricingCatalog;
  modelId: string;
  imageSize: ImageSize;
  referenceImageCount: number;
  at?: string;
}): TokenQuote {
  const at = input.at ?? new Date().toISOString().slice(0, 10);
  const record = activePrice(input.catalog, input.modelId, at);
  const unavailable = ["input_text_tokens", "thinking_tokens", "provider_reported_cost"];
  if (!record || !record.verified) {
    return {
      available: false,
      verified: false,
      reason: record ? `Pricing ${record.pricingVersion} is not verified.` : `No pricing record for ${input.modelId}.`,
      currency: "USD",
      billingUnit: "tokens",
      billingQuantity: null,
      imageOutputTokens: null,
      inputImageTokens: null,
      inputImageTokenKind: "unavailable",
      textInputTokens: null,
      thinkingTokens: null,
      estimatedUsd: null,
      contingencyUsd: null,
      reserveUsd: null,
      accountDiscount: record?.accountDiscount ?? "1",
      unavailable,
    };
  }
  const imageTokens = record.outputImageTokensBySize[input.imageSize];
  const discount = discountBps(record.accountDiscount);
  const imageCost = applyBps(BigInt(imageTokens) * perToken(record.imageOutputUsdPerMillionTokens), discount);
  const inputTokens = input.referenceImageCount * record.inputImageTokensPerImageDefault;
  const inputCost = applyBps(BigInt(inputTokens) * perToken(record.inputUsdPerMillionTokens), discount);
  const estimated = imageCost + inputCost;
  const reserve = applyBps(estimated, 12_000n);
  return {
    available: true,
    verified: true,
    pricingVersion: record.pricingVersion,
    currency: "USD",
    billingUnit: "output_image_tokens",
    billingQuantity: imageTokens,
    imageOutputTokens: imageTokens,
    inputImageTokens: inputTokens,
    inputImageTokenKind: "documented_default",
    textInputTokens: null,
    thinkingTokens: null,
    estimatedUsd: formatUsd(estimated),
    contingencyUsd: formatUsd(reserve - estimated),
    reserveUsd: formatUsd(reserve),
    accountDiscount: record.accountDiscount,
    unavailable,
  };
}

export interface UsageCostParts {
  inputUsd: string;
  outputTextUsd: string;
  outputImageUsd: string;
  totalUsd: string;
}

export interface ActualUsageCost {
  /** usage_calculated is a rate-card math result. It is not an invoice. */
  costStatus: "usage_calculated" | "pending_reconciliation" | "unknown";
  finalUsd: string | null;
  imageOutputTokens: number | null;
  parts: UsageCostParts | null;
  note: string;
}

/** Confirms a charge only when the response includes the token groups the rate card needs. */
export function costFromActualUsage(input: {
  catalog: PricingCatalog;
  modelId: string;
  at?: string;
  outputImageTokens: number | null;
  outputTextTokens: number | null;
  thinkingTokens: number | null;
  inputTokens: number | null;
  inputImageTokens: number | null;
  inputTextTokens: number | null;
}): ActualUsageCost {
  const at = input.at ?? new Date().toISOString().slice(0, 10);
  const record = activePrice(input.catalog, input.modelId, at);
  if (!record?.verified) return { costStatus: "unknown", finalUsd: null, imageOutputTokens: null, parts: null, note: "No verified price for the returned usage." };
  if (record.billingMode === "batch") {
    return { costStatus: "unknown", finalUsd: null, imageOutputTokens: null, parts: null, note: "Batch rates are not the configured billing mode." };
  }
  const hasImage = input.outputImageTokens !== null;
  const hasText = input.outputTextTokens !== null || input.thinkingTokens !== null;
  const hasInput = input.inputTokens !== null || (input.inputImageTokens !== null && input.inputTextTokens !== null);
  if (!hasImage || !hasText || !hasInput) {
    return {
      costStatus: "pending_reconciliation",
      finalUsd: null,
      imageOutputTokens: input.outputImageTokens,
      parts: null,
      note: "The response did not include every billed token group. Missing usage was not stored as zero and the estimate was not recorded as a charge.",
    };
  }
  const discount = discountBps(record.accountDiscount);
  const imageTokens = input.outputImageTokens ?? 0;
  const textTokens = (input.outputTextTokens ?? 0) + (input.thinkingTokens ?? 0);
  const inputTokens = input.inputTokens ?? (input.inputImageTokens ?? 0) + (input.inputTextTokens ?? 0);
  const image = applyBps(BigInt(imageTokens) * perToken(record.imageOutputUsdPerMillionTokens), discount);
  const text = applyBps(BigInt(textTokens) * perToken(record.textOutputUsdPerMillionTokens), discount);
  const inbound = applyBps(BigInt(inputTokens) * perToken(record.inputUsdPerMillionTokens), discount);
  const parts = {
    inputUsd: formatUsd(inbound),
    outputTextUsd: formatUsd(text),
    outputImageUsd: formatUsd(image),
    totalUsd: formatUsd(image + text + inbound),
  };
  return {
    costStatus: "usage_calculated",
    finalUsd: parts.totalUsd,
    imageOutputTokens: input.outputImageTokens,
    parts,
    note: "usage_calculated from modality token counts and the standard rate card. Text and thinking use the text output rate. Image tokens use the image output rate. This is not an invoice-confirmed charge.",
  };
}
