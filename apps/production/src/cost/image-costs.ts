import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { addUsd, formatUsd, parseUsd } from "../money.ts";
import type { ProviderCall } from "./ledger.ts";

export interface ImageCostRow {
  image: string;
  stage: string;
  model: string;
  resolution: string;
  inputTokens: string;
  outputTextTokens: string;
  imageTokens: string;
  estimated: string;
  usage: string;
  billing: string;
  repair: boolean;
  failed: boolean;
}

export interface ImageCostTable {
  present: boolean;
  rows: ImageCostRow[];
  estimatedUsd: string;
  usageCalculatedUsd: string;
  invoiceConfirmedUsd: string;
  pendingUsd: string;
  successfulCalls: number;
  failedCalls: number;
  repairCalls: number;
  averageUsd: string;
  reservedUsd: string;
  remainingUsd: string;
  remainingSlots: number;
  approvedAverageUsd: string;
  byStage: Array<{ stage: string; calls: number; estimatedUsd: string }>;
}

function money(call: ProviderCall): bigint {
  if (call.costStatus === "usage_calculated" || call.costStatus === "invoice_confirmed") return parseUsd(call.finalCostUsd ?? "0");
  return parseUsd(call.estimatedCostUsd ?? call.reservedCostUsd ?? "0");
}

export function readImageCosts(projectDir: string, approvedAssetIds: ReadonlySet<string> = new Set()): ImageCostTable {
  const path = join(projectDir, "provider_calls.json");
  if (!existsSync(path)) {
    return empty();
  }
  const file = JSON.parse(readFileSync(path, "utf8")) as { budget?: { totalUsd?: string; maxCalls?: number }; calls?: ProviderCall[] };
  const calls = file.calls ?? [];
  const rows = calls.map((call) => ({
    image: call.assetId ?? call.targetId,
    stage: call.workflowStep,
    model: call.modelId,
    resolution: call.resolution,
    inputTokens: call.usage?.inputTextTokens == null && call.usage?.inputImageTokens == null ? "unavailable" : String((call.usage?.inputTextTokens ?? 0) + (call.usage?.inputImageTokens ?? 0)),
    outputTextTokens: token(call.usage?.outputTextTokens, call.usage?.thinkingTokens),
    imageTokens: call.usage?.outputImageTokens === null || call.usage?.outputImageTokens === undefined ? "unavailable" : String(call.usage.outputImageTokens),
    estimated: call.estimatedCostUsd ?? "unavailable",
    usage: call.costStatus === "usage_calculated" || call.costStatus === "invoice_confirmed" ? call.finalCostUsd ?? "unavailable" : "unavailable",
    billing: call.costStatus,
    repair: call.attemptNo > 1,
    failed: call.state.startsWith("failed") || call.state === "needs_reconcile",
  }));
  const estimated = addUsd(calls.filter((call) => call.estimatedCostUsd).map((call) => parseUsd(call.estimatedCostUsd!)));
  const usage = addUsd(calls.filter((call) => call.costStatus === "usage_calculated" && call.finalCostUsd).map((call) => parseUsd(call.finalCostUsd!)));
  const invoice = addUsd(calls.filter((call) => call.costStatus === "invoice_confirmed" && call.finalCostUsd).map((call) => parseUsd(call.finalCostUsd!)));
  const pending = addUsd(calls.filter((call) => call.costStatus === "pending_reconciliation").map((call) => parseUsd(call.reservedCostUsd || call.estimatedCostUsd || "0")));
  const reserved = addUsd(calls.map((call) => parseUsd(call.reservedCostUsd || "0")));
  const budget = parseUsd(file.budget?.totalUsd ?? "0");
  const spent = addUsd(calls.filter((call) => call.state === "succeeded" || call.state === "needs_reconcile" || call.state === "failed_billed").map(money));
  const successes = calls.filter((call) => call.state === "succeeded");
  const approved = successes.filter((call) => call.assetId && approvedAssetIds.has(call.assetId));
  const stages = new Map<string, ProviderCall[]>();
  for (const call of calls) {
    const list = stages.get(call.workflowStep) ?? [];
    list.push(call);
    stages.set(call.workflowStep, list);
  }
  const maxCalls = file.budget?.maxCalls ?? 0;
  const usedSlots = calls.filter((call) => call.submittedAt && call.costStatus !== "not_metered").length;
  return {
    present: true,
    rows,
    estimatedUsd: formatUsd(estimated),
    usageCalculatedUsd: formatUsd(usage),
    invoiceConfirmedUsd: formatUsd(invoice),
    pendingUsd: formatUsd(pending),
    successfulCalls: successes.length,
    failedCalls: calls.filter((call) => call.state.startsWith("failed") || call.state === "needs_reconcile").length,
    repairCalls: calls.filter((call) => call.attemptNo > 1).length,
    averageUsd: successes.length ? formatUsd(addUsd(successes.map(money)) / BigInt(successes.length)) : "0.00000000",
    reservedUsd: formatUsd(reserved),
    remainingUsd: formatUsd(budget > spent ? budget - spent : 0n),
    remainingSlots: Math.max(0, maxCalls - usedSlots),
    approvedAverageUsd: approved.length ? formatUsd(addUsd(approved.map(money)) / BigInt(approved.length)) : "0.00000000",
    byStage: [...stages.entries()].map(([stage, list]) => ({
      stage,
      calls: list.length,
      estimatedUsd: formatUsd(addUsd(list.filter((call) => call.estimatedCostUsd).map((call) => parseUsd(call.estimatedCostUsd!)))),
    })),
  };
}

function token(text: number | null | undefined, thinking: number | null | undefined): string {
  if ((text === null || text === undefined) && (thinking === null || thinking === undefined)) return "unavailable";
  return String((text ?? 0) + (thinking ?? 0));
}

function empty(): ImageCostTable {
  return {
    present: false,
    rows: [],
    estimatedUsd: "0.00000000",
    usageCalculatedUsd: "0.00000000",
    invoiceConfirmedUsd: "0.00000000",
    pendingUsd: "0.00000000",
    successfulCalls: 0,
    failedCalls: 0,
    repairCalls: 0,
    averageUsd: "0.00000000",
    reservedUsd: "0.00000000",
    remainingUsd: "0.00000000",
    remainingSlots: 0,
    approvedAverageUsd: "0.00000000",
    byStage: [],
  };
}
