import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { executePaidCall } from "../../src/cost/gate.ts";
import { BudgetRejected, ProviderCallBook, g2Allowance, openCallBook, type ReserveInput } from "../../src/cost/ledger.ts";
import { activePrice, costFromActualUsage, loadPricingCatalog, quoteImageCall, type PricingCatalog, type PricingRecord } from "../../src/cost/pricing.ts";
import { readImageCosts } from "../../src/cost/image-costs.ts";
import { generationRows, projectReport, stepReport, toCsv } from "../../src/cost/report.ts";
import { patternedPng } from "../../src/image/png.ts";
import { NanoBananaClient, ProviderError, normalizeUsage } from "../../src/providers/nano-banana.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { runCharacterDesign } from "../../src/workflows/run.ts";
import { needsLocalData } from "../helpers/local-data.ts";

const catalog = loadPricingCatalog();
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/first-light-demo/project.json", "utf8")));

function budget(total = "5.00000000", maxCalls = 10) {
  return ProviderCallBook.memory({ totalUsd: total, maxCalls, maxPerCallUsd: null });
}

function reservation(quote = quoteImageCall({ catalog, modelId: "gemini-nano-banana-3", imageSize: "1K", referenceImageCount: 0 })): ReserveInput {
  return {
    projectId: "FIRST_LIGHT_DEMO",
    workflowName: "character-design",
    workflowStep: "character_design",
    modelId: "gemini-nano-banana-3",
    targetKind: "character",
    targetId: "MIRA",
    attemptNo: 1,
    promptHash: "abc",
    resolution: "1K",
    referenceImageCount: 0,
    quote,
    characterId: "MIRA",
  };
}

test("pricing lookup uses the verified Nano Banana 3 record", () => {
  const record = activePrice(catalog, "gemini-nano-banana-3", "2026-12-14");
  assert.equal(record?.verified, true);
  assert.equal(record?.imageOutputUsdPerMillionTokens, "30");
  assert.equal(record?.outputImageTokensBySize["1K"], 1120);
});

test("account discount changes the estimate", () => {
  const record = structuredClone(activePrice(catalog, "gemini-nano-banana-3", "2026-12-14")!) as PricingRecord;
  record.accountDiscount = "0.5";
  const discounted: PricingCatalog = { currency: "USD", records: [record] };
  const quote = quoteImageCall({ catalog: discounted, modelId: record.modelId, imageSize: "1K", referenceImageCount: 0 });
  assert.equal(quote.estimatedUsd, "0.01680000");
});

test("resolution changes the image-output estimate", () => {
  const oneK = quoteImageCall({ catalog, modelId: "gemini-nano-banana-3", imageSize: "1K", referenceImageCount: 0 });
  const twoK = quoteImageCall({ catalog, modelId: "gemini-nano-banana-3", imageSize: "2K", referenceImageCount: 0 });
  assert.equal(oneK.estimatedUsd, "0.03360000");
  assert.equal(twoK.estimatedUsd, "0.05040000");
  assert.equal(oneK.reserveUsd, "0.04032000");
});

test("missing pricing does not become a confirmed cost", () => {
  const quote = quoteImageCall({ catalog, modelId: "missing-model", imageSize: "1K", referenceImageCount: 0 });
  assert.equal(quote.available, false);
  assert.equal(quote.estimatedUsd, null);
  assert.equal(costFromActualUsage({ catalog, modelId: "missing-model", outputImageTokens: 1120, outputTextTokens: 0, thinkingTokens: 0, inputTokens: 0, inputImageTokens: 0, inputTextTokens: 0 }).costStatus, "unknown");
});

test("Interactions API modality usage is priced by modality", () => {
  const usage = normalizeUsage({
    total_tokens: 2197,
    total_input_tokens: 303,
    total_output_tokens: 1120,
    total_thought_tokens: 774,
    input_tokens_by_modality: [{ modality: "text", tokens: 303 }],
    output_tokens_by_modality: [{ modality: "image", tokens: 1120 }],
  });
  assert.equal(usage.inputTokens, 303);
  assert.equal(usage.outputImageTokens, 1120);
  assert.equal(usage.thinkingTokens, 774);
  assert.equal(usage.outputTextTokens, null);
  const cost = costFromActualUsage({
    catalog,
    modelId: "gemini-nano-banana-3",
    outputImageTokens: usage.outputImageTokens,
    outputTextTokens: usage.outputTextTokens,
    thinkingTokens: usage.thinkingTokens,
    inputTokens: usage.inputTokens,
    inputImageTokens: usage.inputImageTokens,
    inputTextTokens: usage.inputTextTokens,
  });
  assert.equal(cost.costStatus, "usage_calculated");
  assert.equal(cost.parts?.outputImageUsd, "0.03360000");
  assert.equal(cost.finalUsd, "0.03985950");
});

test("token metadata is extracted only from fields that are present", () => {
  const usage = normalizeUsage({
    promptTokenCount: 1200,
    candidatesTokenCount: 1300,
    totalTokenCount: 2500,
    thoughtsTokenCount: 40,
    promptTokensDetails: [{ modality: "TEXT", tokenCount: 80 }, { modality: "IMAGE", tokenCount: 1120 }],
    candidatesTokensDetails: [{ modality: "IMAGE", tokenCount: 1120 }, { modality: "TEXT", tokenCount: 20 }],
  });
  assert.equal(usage.availability.input_image_tokens, "actual");
  assert.equal(usage.inputImageTokens, 1120);
  assert.equal(usage.outputImageTokens, 1120);
  assert.equal(usage.thinkingTokens, 40);
  const missing = normalizeUsage(undefined);
  assert.equal(missing.availability.output_image_tokens, "unavailable");
  assert.equal(missing.outputImageTokens, null);
  assert.equal(missing.totalTokens, null);
});

test("partial usage is not stored as a confirmed charge", () => {
  const partial = costFromActualUsage({ catalog, modelId: "gemini-nano-banana-3", outputImageTokens: 1120, outputTextTokens: null, thinkingTokens: null, inputTokens: null, inputImageTokens: null, inputTextTokens: null });
  assert.equal(partial.costStatus, "pending_reconciliation");
  assert.equal(partial.finalUsd, null);
  assert.equal(partial.parts, null);
  const full = costFromActualUsage({ catalog, modelId: "gemini-nano-banana-3", outputImageTokens: 1120, outputTextTokens: 0, thinkingTokens: 10, inputTokens: 100, inputImageTokens: null, inputTextTokens: null });
  assert.equal(full.costStatus, "usage_calculated");
  assert.equal(full.finalUsd, "0.03382500");
  assert.equal(full.parts?.outputImageUsd, "0.03360000");
  assert.equal(full.parts?.inputUsd, "0.00015000");
  assert.equal(full.parts?.outputTextUsd, "0.00007500");
});

test("budget reservation rejects an insufficient balance and the 20 percent contingency", async () => {
  const quote = quoteImageCall({ catalog, modelId: "gemini-nano-banana-3", imageSize: "1K", referenceImageCount: 0 });
  const tight = budget("0.03360000");
  await assert.rejects(() => tight.reserve(reservation(quote)), (error: unknown) => error instanceof BudgetRejected);
  const exact = budget(quote.reserveUsd!);
  const call = await exact.reserve(reservation(quote));
  assert.equal(call.reservedCostUsd, quote.reserveUsd);
  assert.equal(call.estimatedCostUsd, quote.estimatedUsd);
  assert.equal(call.finalCostUsd, null);
});

test("concurrent reservations cannot exceed the budget", async () => {
  const quote = quoteImageCall({ catalog, modelId: "gemini-nano-banana-3", imageSize: "1K", referenceImageCount: 0 });
  const book = budget(quote.reserveUsd!);
  const results = await Promise.allSettled([book.reserve(reservation(quote)), book.reserve(reservation(quote))]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(book.list().length, 1);
});

test("p90 plus 20 percent blocks G2 when history is deep enough", async () => {
  const book = budget("20.00000000");
  const quote = quoteImageCall({ catalog, modelId: "gemini-nano-banana-3", imageSize: "1K", referenceImageCount: 0 });
  const amounts = ["0.01000000", "0.01000000", "0.01000000", "0.01000000", "0.10000000"];
  for (let index = 0; index < 5; index++) {
    const call = await book.reserve({ ...reservation(quote), attemptNo: index + 1, promptHash: `p90-${index}` });
    await book.markSubmitting(call.id);
    await book.markSubmitted(call.id);
    await book.settleSuccess(call.id, { costStatus: "estimated", actualFinalUsd: null, note: "estimated", usage: { generatedImageCount: 1 } });
    await book.reconcile(call.id, { state: "succeeded", note: "priced from a mock invoice", finalUsd: amounts[index], costStatus: "invoice_confirmed" });
  }
  const blocked = g2Allowance(book.list(), quote, 11000000n, { modelId: "gemini-nano-banana-3", resolution: "1K" });
  assert.equal(blocked.basis, "p90");
  assert.equal(blocked.sampleSize, 5);
  assert.equal(blocked.amountUsd, "0.12000000");
  assert.equal(blocked.allowed, false);
  const thin = g2Allowance(book.list().slice(0, 2), quote, 100000000n, { modelId: "gemini-nano-banana-3", resolution: "1K" });
  assert.equal(thin.basis, "conservative_pricing");
  assert.equal(thin.sampleSize, 0);
});

test("successful, unbilled, billed, and timed-out calls keep distinct ledger states", async () => {
  const quote = quoteImageCall({ catalog, modelId: "gemini-nano-banana-3", imageSize: "1K", referenceImageCount: 0 });
  const book = budget("5.00000000");
  let calls = 0;
  const provider = {
    id: "nano-banana" as const,
    mock: false,
    modelId: "gemini-nano-banana-3",
    async generate() {
      calls += 1;
      if (calls === 1) {
        return {
          modelId: "gemini-nano-banana-3",
          mimeType: "image/png",
          bytes: patternedPng(),
          referenceAssetIds: [],
          providerRequestId: "int_ok",
          usage: { detail: normalizeUsage({ promptTokenCount: 10, candidatesTokenCount: 1120, thoughtsTokenCount: 0, totalTokenCount: 1130, candidatesTokensDetails: [{ modality: "IMAGE", tokenCount: 1120 }], promptTokensDetails: [{ modality: "TEXT", tokenCount: 10 }] }) },
        };
      }
      throw new ProviderError(calls === 2 ? "bad_request" : calls === 3 ? "timeout" : "provider", "AIzaSecretKey simulated");
    },
  };
  const ok = await executePaidCall({ book, provider, catalog, request: { prompt: "portrait of Mira", aspectRatio: "3:4", imageSize: "1K", mimeType: "image/png", references: [] }, context: { projectId: "FIRST_LIGHT_DEMO", workflowName: "character-design", workflowStep: "character_design", targetKind: "character", targetId: "MIRA", attemptNo: 1, promptText: "portrait of Mira" } });
  assert.equal(book.get(ok.callId).state, "succeeded");
  assert.equal(book.get(ok.callId).costStatus, "usage_calculated");
  assert.equal(book.get(ok.callId).billingConfidence, "usage_calculated");
  assert.equal(book.get(ok.callId).finalCostUsd, "0.03361500");
  const before = book.remaining();
  await assert.rejects(() => executePaidCall({ book, provider, catalog, request: { prompt: "portrait of Mira", aspectRatio: "3:4", imageSize: "1K", mimeType: "image/png", references: [] }, context: { projectId: "FIRST_LIGHT_DEMO", workflowName: "character-design", workflowStep: "image_repair", targetKind: "character", targetId: "MIRA", attemptNo: 2, promptText: "portrait of Mira" } }));
  assert.equal(book.list().at(-1)?.state, "failed_unbilled");
  assert.equal(book.remaining(), before);
  await assert.rejects(() => executePaidCall({ book, provider, catalog, request: { prompt: "portrait of Mira", aspectRatio: "3:4", imageSize: "1K", mimeType: "image/png", references: [] }, context: { projectId: "FIRST_LIGHT_DEMO", workflowName: "character-design", workflowStep: "image_repair", targetKind: "character", targetId: "MIRA", attemptNo: 3, promptText: "portrait of Mira" } }));
  const timedOut = book.list().at(-1)!;
  assert.equal(timedOut.state, "needs_reconcile");
  assert.equal(timedOut.costStatus, "pending_reconciliation");
  assert.equal(timedOut.finalCostUsd, null);
  assert.equal(calls, 3);
  const dumped = JSON.stringify(book.list());
  assert.equal(dumped.includes("portrait of Mira"), false);
  assert.equal(dumped.includes("AIzaSecretKey"), false);
  const billed = await book.reserve({ ...reservation(quote), workflowStep: "image_repair", targetId: "PROP_OLD_PHONE", attemptNo: 4 });
  await book.markSubmitting(billed.id);
  await book.markSubmitted(billed.id);
  await book.settleFailure(billed.id, { state: "failed_billed", category: "provider", message: "provider billed a failed image" });
  assert.equal(book.get(billed.id).state, "failed_billed");
  assert.equal(book.get(billed.id).finalCostUsd, null);
});

test("a timed-out call is not submitted again by the gate", async () => {
  let calls = 0;
  const provider = { id: "nano-banana" as const, mock: false, modelId: "gemini-nano-banana-3", async generate() { calls += 1; throw new ProviderError("timeout", "lost response"); } };
  const book = budget();
  await assert.rejects(() => executePaidCall({ book, provider, catalog, request: { prompt: "x".repeat(20), aspectRatio: "1:1", imageSize: "1K", mimeType: "image/png", references: [] }, context: { projectId: "FIRST_LIGHT_DEMO", workflowName: "character-design", workflowStep: "character_design", targetKind: "character", targetId: "MIRA", attemptNo: 1, promptText: "x".repeat(20) } }));
  assert.equal(calls, 1);
  assert.equal(book.list()[0]?.state, "needs_reconcile");
});

test("reconciliation keeps an audit trail and can release the reservation", async () => {
  const book = budget();
  const quote = quoteImageCall({ catalog, modelId: "gemini-nano-banana-3", imageSize: "1K", referenceImageCount: 0 });
  const call = await book.reserve(reservation(quote));
  await book.markSubmitting(call.id);
  await book.markSubmitted(call.id);
  await book.settleFailure(call.id, { state: "needs_reconcile", category: "timeout", message: "timeout" });
  const updated = await book.reconcile(call.id, { state: "failed_unbilled", note: "invoice shows no charge", finalUsd: "0", costStatus: "invoice_confirmed" });
  assert.equal(updated.costStatus, "invoice_confirmed");
  assert.equal(updated.billingConfidence, "invoice_confirmed");
  assert.equal(updated.audit.length >= 1, true);
  assert.equal(updated.finalCostUsd, "0.00000000");
  assert.equal(book.remaining(), 500000000n);
});

test("reports, exports, and pricing versions are calculated from the ledger", async () => {
  const book = budget();
  const quote = quoteImageCall({ catalog, modelId: "gemini-nano-banana-3", imageSize: "1K", referenceImageCount: 0 });
  const repairQuote = quoteImageCall({ catalog, modelId: "gemini-nano-banana-3", imageSize: "1K", referenceImageCount: 0 });
  const first = await book.reserve(reservation(quote));
  await book.markSubmitting(first.id);
  await book.markSubmitted(first.id);
  await book.settleSuccess(first.id, { costStatus: "estimated", actualFinalUsd: null, note: "no token split", usage: { generatedImageCount: 1, totalTokens: null } });
  await book.attachAsset(first.id, "ast_ok", 1);
  const repair = await book.reserve({ ...reservation(repairQuote), workflowStep: "image_repair", attemptNo: 2 });
  await book.markSubmitting(repair.id);
  await book.markSubmitted(repair.id);
  await book.settleFailure(repair.id, { state: "failed_billed", category: "provider", message: "billed failure" });
  const summary = projectReport(book, "FIRST_LIGHT_DEMO");
  assert.equal(summary.successfulCalls, 1);
  assert.equal(summary.failedBilledCalls, 1);
  assert.equal(summary.acceptedImages, 1);
  assert.equal(summary.confirmedUsd, "0.00000000");
  assert.equal(summary.invoiceConfirmedUsd, "0.00000000");
  assert.equal(summary.usageCalculatedUsd, "0.00000000");
  assert.equal(summary.projectSpendUsd, "0.06720000");
  assert.ok(summary.estimatedOutstandingUsd !== "0.00000000");
  assert.equal(summary.averageCostPerAcceptedImageUsd, "0.06720000");
  const steps = stepReport(book, "FIRST_LIGHT_DEMO");
  assert.equal(steps.find((step) => step.workflowStep === "character_design")?.calls, 1);
  assert.equal(steps.find((step) => step.workflowStep === "image_repair")?.calls, 1);
  const csv = toCsv(generationRows(book, "FIRST_LIGHT_DEMO") as Array<Record<string, unknown>>);
  assert.match(csv, /character_design/);
  assert.equal(JSON.parse(JSON.stringify(generationRows(book, "FIRST_LIGHT_DEMO"))).length, 2);
  const older = structuredClone(activePrice(catalog, "gemini-nano-banana-3", "2026-12-14")!) as PricingRecord;
  older.pricingVersion = "old-unverified-test";
  older.effectiveFrom = "2026-01-01";
  older.effectiveTo = "2026-12-14";
  older.imageOutputUsdPerMillionTokens = "10";
  const versioned: PricingCatalog = { currency: "USD", records: [older, activePrice(catalog, "gemini-nano-banana-3", "2026-12-14")!] };
  assert.equal(quoteImageCall({ catalog: versioned, modelId: older.modelId, imageSize: "1K", referenceImageCount: 0, at: "2026-06-01" }).pricingVersion, "old-unverified-test");
  assert.equal(quoteImageCall({ catalog: versioned, modelId: older.modelId, imageSize: "1K", referenceImageCount: 0, at: "2026-12-14" }).pricingVersion, "gemini-nano-banana-3-standard-2026-12-14");
  assert.equal(versioned.records.length, 2);
});

test("the local ledger survives a reload and the live workflow reserves before fetch", async () => {
  const root = mkdtempSync(join(tmpdir(), "eros-cost-"));
  const first = openCallBook(root, "FIRST_LIGHT_DEMO", { totalUsd: "5.00000000", maxCalls: 3, maxPerCallUsd: null });
  const quote = quoteImageCall({ catalog, modelId: "gemini-nano-banana-3", imageSize: "1K", referenceImageCount: 0 });
  await first.reserve(reservation(quote));
  const reloaded = openCallBook(root, "FIRST_LIGHT_DEMO", { totalUsd: "1.00000000", maxCalls: 1, maxPerCallUsd: null });
  assert.equal(reloaded.list().length, 1);
  assert.equal(reloaded.budget.totalUsd, "5.00000000");
  await reloaded.reconcile(reloaded.list()[0]!.id, { state: "failed_unbilled", note: "Seed row was never submitted." });
  let fetches = 0;
  const provider = new NanoBananaClient({
    modelId: "gemini-nano-banana-3",
    apiKey: "test-key",
    apiBase: "https://example.invalid",
    apiVersion: "v1beta",
    timeoutMs: 1000,
    allowPaid: true,
    confirmPaid: true,
    estimateUsd: 0,
    imageSize: "1K",
    fetchImpl: async () => {
      fetches += 1;
      assert.equal(fetches, 1);
      assert.equal(reloaded.list().some((call) => call.state === "submitted" || call.state === "submitting" || call.state === "reserved"), true);
      return new Response(JSON.stringify({ id: "int_workflow", steps: [{ type: "model_output", content: [{ type: "image", data: patternedPng().toString("base64"), mime_type: "image/png" }] }] }), { status: 200 });
    },
  });
  const store = new FileAssetStore(root);
  const result = await runCharacterDesign({ project, characterCode: "MIRA" }, { store, provider, imageSize: "1K", ledger: reloaded, catalog });
  assert.equal(fetches, 1);
  assert.equal(result.assets.length, 1);
  assert.equal(reloaded.list().some((call) => call.assetId === result.assets[0]?.assetId), true);
  assert.equal(readFileSync(join(root, "FIRST_LIGHT_DEMO", "provider_calls.json"), "utf8").includes("test-key"), false);
  assert.equal(reloaded.get(reloaded.list().find((call) => call.assetId === result.assets[0]?.assetId)!.id).costStatus, "pending_reconciliation");
});

test("a candidate token total is not priced as image tokens", () => {
  const usage = normalizeUsage({ promptTokenCount: 10, candidatesTokenCount: 5000, thoughtsTokenCount: 0 });
  const cost = costFromActualUsage({
    catalog,
    modelId: "gemini-nano-banana-3",
    outputImageTokens: usage.outputImageTokens,
    outputTextTokens: usage.outputTextTokens,
    thinkingTokens: usage.thinkingTokens,
    inputTokens: usage.inputTokens,
    inputImageTokens: usage.inputImageTokens,
    inputTextTokens: usage.inputTextTokens,
  });
  assert.equal(usage.outputImageTokens, null);
  assert.equal(cost.costStatus, "pending_reconciliation");
  assert.equal(cost.finalUsd, null);
});

test("the original generation rows stay estimated inside the stored ledger", needsLocalData("outputs/FIRST_LIGHT_DEMO/provider_calls.json"), () => {
  const path = "outputs/FIRST_LIGHT_DEMO/provider_calls.json";
  const before = readFileSync(path);
  const file = JSON.parse(before.toString()) as { budget: { maxCalls: number; totalUsd: string }; calls: Array<{ id: string; state: string; costStatus: string; projectId: string }> };
  const historical = [
    "f0f86678-5726-430f-9947-94b92d15cffd",
    "3dcc1e14-6683-4ac1-847b-0a9bbf8aa41a",
    "4f2db4d5-acfb-4ea2-8c14-812c88926e0d",
    "e513cccd-b6e1-4fd1-a02c-47bcda5cdb34",
    "e5bec1c8-a91e-46f2-99d9-670df42ce6ea",
    "ab7ac267-e809-4992-8cf7-00cdd36530de",
    "1c7c4bcb-9157-47d4-a739-8936d1dff6ec",
    "a31bec64-199f-4888-8baa-9b396293243c",
    "a09ee38d-831e-479f-9632-1208465e4bad",
    "d001b47b-e8a5-4696-a549-460c7b7e03be",
    "4c18b6e4-0dc4-4b11-90ba-811f6d062ef9",
  ];
  assert.equal(file.budget.totalUsd, "5.00000000");
  assert.equal(file.budget.maxCalls, 24);
  for (const id of historical) {
    const call = file.calls.find((item) => item.id === id);
    assert.equal(call?.projectId, "FIRST_LIGHT_DEMO");
    assert.equal(call?.state, "succeeded");
    assert.equal(call?.costStatus, "estimated");
  }
  const table = readImageCosts("outputs/FIRST_LIGHT_DEMO");
  assert.equal(table.invoiceConfirmedUsd, "0.00000000");
  assert.equal(readFileSync(path).equals(before), true);
});
