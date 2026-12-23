import { addUsd, formatUsd, parseUsd } from "../money.ts";
import { heldAmount, invoiceAmount, spendAmount, usageCalculatedAmount, type ProviderCall, type ProviderCallBook } from "./ledger.ts";

export interface ProjectCostReport {
  projectId: string;
  currency: "USD";
  storage: "local-json";
  productionDatabase: false;
  budgetUsd: string;
  reservedUsd: string;
  confirmedUsd: string;
  invoiceConfirmedUsd: string;
  usageCalculatedUsd: string;
  failedBilledHeldUsd: string;
  projectSpendUsd: string;
  estimatedOutstandingUsd: string;
  unreconciledUsd: string;
  remainingUsd: string;
  calls: number;
  successfulCalls: number;
  failedBilledCalls: number;
  failedUnbilledCalls: number;
  pendingReconciliation: number;
  providerReportedTokens: number | null;
  tokenAvailability: "actual" | "partial" | "unavailable";
  acceptedImages: number;
  paidAttempts: number;
  averageCostPerGenerationUsd: string | null;
  averageCostPerAcceptedImageUsd: string | null;
  inr: null | { amount: string; rate: string; source: string; asOf: string; note: string };
}

export interface StepRow {
  workflowStep: string;
  calls: number;
  providerReportedTokens: number | null;
  tokenAvailability: "actual" | "partial" | "unavailable";
  estimatedSpendUsd: string;
  confirmedSpendUsd: string;
  usageCalculatedSpendUsd: string;
  projectSpendUsd: string;
}

const STEP_ORDER = [
  "character_design",
  "character_reference_sheet",
  "expression_set",
  "costume_reference",
  "prop_reference",
  "location_design",
  "scene_key",
  "storyboard_frame",
  "keyframe_first",
  "keyframe_middle",
  "keyframe_last",
  "frame_patch",
  "image_repair",
];

function shownToken(call: ProviderCall, field: keyof ProviderCall["usage"], availabilityKey: string): number | null {
  if (call.usage.availability[availabilityKey] !== "actual") return null;
  const value = call.usage[field];
  return typeof value === "number" ? value : null;
}

function tokensOf(call: ProviderCall): { total: number | null; availability: "actual" | "partial" | "unavailable" } {
  const actual = Object.values(call.usage.availability).filter((item) => item === "actual").length;
  const total = shownToken(call, "totalTokens", "total_tokens");
  if (total !== null) return { total, availability: "actual" };
  if (actual > 0) return { total: null, availability: "partial" };
  return { total: null, availability: "unavailable" };
}

export function projectReport(book: ProviderCallBook, projectId: string, inr?: { rate: string; source: string; asOf: string }): ProjectCostReport {
  const calls = book.list().filter((call) => call.projectId === projectId);
  const invoiced = addUsd(calls.map(invoiceAmount));
  const calculated = addUsd(calls.map(usageCalculatedAmount));
  const reserved = addUsd(calls.filter((call) => call.state === "reserved" || call.state === "submitting" || call.state === "submitted").map((call) => parseUsd(call.reservedCostUsd)));
  const estimatedOutstanding = addUsd(calls.filter((call) => call.state === "succeeded" && call.costStatus === "estimated" && call.estimatedCostUsd).map((call) => parseUsd(call.estimatedCostUsd!)));
  const failedBilledHeld = addUsd(calls.filter((call) => call.state === "failed_billed" && call.costStatus !== "invoice_confirmed" && call.costStatus !== "usage_calculated").map((call) => parseUsd(call.reservedCostUsd)));
  const unreconciled = addUsd(calls.filter((call) => call.state === "needs_reconcile" || call.state === "needs_person").map((call) => parseUsd(call.reservedCostUsd)));
  const remaining = parseUsd(book.budget.totalUsd) - addUsd(calls.map(heldAmount)) - invoiced - calculated;
  const projectSpend = addUsd(calls.map(spendAmount));
  const paid = calls.filter((call) => call.submittedAt && call.costStatus !== "not_metered");
  const accepted = calls.filter((call) => call.state === "succeeded" && call.assetId && call.usage.storedImageCount > 0);
  const generationCosts = calls.map(spendAmount).filter((amount) => amount > 0n);
  const reported = calls.map((call) => tokensOf(call).total).filter((value): value is number => value !== null);
  const anyActual = calls.some((call) => tokensOf(call).availability === "actual");
  const anyPartial = calls.some((call) => tokensOf(call).availability === "partial");
  return {
    projectId,
    currency: "USD",
    storage: "local-json",
    productionDatabase: false,
    budgetUsd: book.budget.totalUsd,
    reservedUsd: formatUsd(reserved),
    confirmedUsd: formatUsd(invoiced),
    invoiceConfirmedUsd: formatUsd(invoiced),
    usageCalculatedUsd: formatUsd(calculated),
    failedBilledHeldUsd: formatUsd(failedBilledHeld),
    projectSpendUsd: formatUsd(projectSpend),
    estimatedOutstandingUsd: formatUsd(estimatedOutstanding),
    unreconciledUsd: formatUsd(unreconciled),
    remainingUsd: formatUsd(remaining),
    calls: calls.length,
    successfulCalls: calls.filter((call) => call.state === "succeeded").length,
    failedBilledCalls: calls.filter((call) => call.state === "failed_billed").length,
    failedUnbilledCalls: calls.filter((call) => call.state === "failed_unbilled").length,
    pendingReconciliation: calls.filter((call) => call.state === "needs_reconcile" || call.state === "needs_person").length,
    providerReportedTokens: reported.length ? reported.reduce((sum, value) => sum + value, 0) : null,
    tokenAvailability: anyActual ? "actual" : anyPartial ? "partial" : "unavailable",
    acceptedImages: accepted.length,
    paidAttempts: paid.length,
    averageCostPerGenerationUsd: generationCosts.length ? formatUsd(addUsd(generationCosts) / BigInt(generationCosts.length)) : null,
    averageCostPerAcceptedImageUsd: accepted.length ? formatUsd(projectSpend / BigInt(accepted.length)) : null,
    inr: inr ? { amount: formatUsd((invoiced * parseRate(inr.rate)) / 100_000_000n), rate: inr.rate, source: inr.source, asOf: inr.asOf, note: "INR converts invoice-confirmed USD only. It is a display figure." } : null,
  };
}

function parseRate(rate: string): bigint {
  const [whole, frac = ""] = rate.split(".");
  return BigInt(whole) * 100_000_000n + BigInt((frac + "00000000").slice(0, 8));
}

export function stepReport(book: ProviderCallBook, projectId: string): StepRow[] {
  const calls = book.list().filter((call) => call.projectId === projectId);
  const steps = [...new Set([...STEP_ORDER, ...calls.map((call) => call.workflowStep)])];
  return steps.map((step) => {
    const rows = calls.filter((call) => call.workflowStep === step);
    const reported = rows.map((call) => tokensOf(call).total).filter((value): value is number => value !== null);
    const anyActual = rows.some((call) => tokensOf(call).availability === "actual");
    return {
      workflowStep: step,
      calls: rows.length,
      providerReportedTokens: reported.length ? reported.reduce((sum, value) => sum + value, 0) : null,
      tokenAvailability: rows.length === 0 ? "unavailable" : anyActual ? "actual" : reported.length ? "partial" : "unavailable",
      estimatedSpendUsd: formatUsd(addUsd(rows.filter((call) => call.estimatedCostUsd).map((call) => parseUsd(call.estimatedCostUsd!)))),
      confirmedSpendUsd: formatUsd(addUsd(rows.map(invoiceAmount))),
      usageCalculatedSpendUsd: formatUsd(addUsd(rows.map(usageCalculatedAmount))),
      projectSpendUsd: formatUsd(addUsd(rows.map(spendAmount))),
    };
  });
}

export function generationRows(book: ProviderCallBook, projectId: string, filters?: { workflowStep?: string; modelId?: string; resolution?: string; state?: string }) {
  return book.list().filter((call) => {
    if (call.projectId !== projectId) return false;
    if (filters?.workflowStep && call.workflowStep !== filters.workflowStep) return false;
    if (filters?.modelId && call.modelId !== filters.modelId) return false;
    if (filters?.resolution && call.resolution !== filters.resolution) return false;
    if (filters?.state && call.state !== filters.state) return false;
    return true;
  }).map((call) => ({
    callId: call.id,
    assetId: call.assetId,
    projectId: call.projectId,
    workflowStep: call.workflowStep,
    provider: call.provider,
    modelId: call.modelId,
    resolution: call.resolution,
    attemptNo: call.attemptNo,
    inputTextTokens: shownToken(call, "inputTextTokens", "input_text_tokens"),
    outputTextTokens: shownToken(call, "outputTextTokens", "output_text_tokens"),
    inputImageTokens: shownToken(call, "inputImageTokens", "input_image_tokens"),
    outputImageTokens: shownToken(call, "outputImageTokens", "output_image_tokens"),
    thinkingTokens: shownToken(call, "thinkingTokens", "thinking_tokens"),
    totalTokens: shownToken(call, "totalTokens", "total_tokens"),
    tokenAvailability: tokensOf(call).availability,
    referenceImages: call.usage.referenceImageCount,
    generatedImages: call.usage.generatedImageCount,
    estimatedCostUsd: call.estimatedCostUsd,
    finalCostUsd: call.finalCostUsd,
    costStatus: call.costStatus,
    durationMs: call.durationMs,
    outcome: call.state,
    pricingVersion: call.pricingVersion,
  }));
}

export function toCsv(rows: Array<Record<string, unknown>>): string {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]!);
  const lines = [headers.join(",")];
  for (const row of rows) {
    lines.push(headers.map((header) => csvCell(row[header])).join(","));
  }
  return lines.join("\n");
}

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
