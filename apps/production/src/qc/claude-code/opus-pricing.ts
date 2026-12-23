import { readFileSync } from "node:fs";
import { join } from "node:path";
import { resolveErosPaths } from "../../paths.ts";
import type { ClaudeSessionUsage } from "./stream-outcome.ts";

export interface OpusTokenCostBreakdown {
  inputCostUsd: number;
  outputCostUsd: number;
  cacheReadCostUsd: number;
  cacheCreationCostUsd: number;
  tokenDerivedTotalUsd: number;
  providerReportedTotalUsd: number | null;
  /** providerReportedTotalUsd − tokenDerivedTotalUsd when provider total is present. */
  reconciliationDeltaUsd: number | null;
  totalActualUsd: number;
  usageSource: "provider_total" | "token_derived" | "unavailable";
}

type Rates = {
  perMillionTokens: {
    input: number;
    output: number;
    cacheReadInput: number;
    cacheCreationInput: number;
  };
};

let cachedRates: Rates | null = null;

function loadRates(): Rates {
  if (cachedRates) return cachedRates;
  const path = join(resolveErosPaths().repoRoot, "data/pricing/claude-opus-5-5.json");
  cachedRates = JSON.parse(readFileSync(path, "utf8")) as Rates;
  return cachedRates;
}

export function computeOpusTokenCost(usage: ClaudeSessionUsage): OpusTokenCostBreakdown {
  const rates = loadRates().perMillionTokens;
  const input = usage.inputTokens ?? 0;
  const output = usage.outputTokens ?? 0;
  const cacheRead = usage.cacheReadInputTokens ?? 0;
  const cacheCreate = usage.cacheCreationInputTokens ?? 0;
  const inputCostUsd = (input / 1_000_000) * rates.input;
  const outputCostUsd = (output / 1_000_000) * rates.output;
  const cacheReadCostUsd = (cacheRead / 1_000_000) * rates.cacheReadInput;
  const cacheCreationCostUsd = (cacheCreate / 1_000_000) * rates.cacheCreationInput;
  const tokenDerivedTotalUsd = inputCostUsd + outputCostUsd + cacheReadCostUsd + cacheCreationCostUsd;
  const provider = usage.providerReportedCostUsd;
  const hasProvider = provider !== null && Number.isFinite(provider);
  const hasTokens = usage.inputTokens !== null || usage.outputTokens !== null;
  const usageSource: OpusTokenCostBreakdown["usageSource"] = hasProvider
    ? "provider_total"
    : hasTokens
      ? "token_derived"
      : "unavailable";
  const totalActualUsd = hasProvider ? provider! : hasTokens ? tokenDerivedTotalUsd : 0;
  const reconciliationDeltaUsd = hasProvider ? provider! - tokenDerivedTotalUsd : null;
  return {
    inputCostUsd,
    outputCostUsd,
    cacheReadCostUsd,
    cacheCreationCostUsd,
    tokenDerivedTotalUsd,
    providerReportedTotalUsd: hasProvider ? provider : null,
    reconciliationDeltaUsd,
    totalActualUsd,
    usageSource,
  };
}