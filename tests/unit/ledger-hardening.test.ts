import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { reclaimStaleLock } from "../../src/cost/file-lock.ts";
import { executePaidCall } from "../../src/cost/gate.ts";
import { OpenReservationError, openCallBook, spendAmount } from "../../src/cost/ledger.ts";
import { costFromActualUsage, loadPricingCatalog, quoteImageCall } from "../../src/cost/pricing.ts";
import { generationRows, projectReport, stepReport, toCsv } from "../../src/cost/report.ts";
import { addUsd, formatUsd, parseUsd } from "../../src/money.ts";
import { ProviderError, normalizeUsage, parseInteractionBody } from "../../src/providers/nano-banana.ts";

const catalog = loadPricingCatalog();
const quote = quoteImageCall({ catalog, modelId: "gemini-nano-banana-3", imageSize: "1K", referenceImageCount: 0 });
const fixtures = JSON.parse(readFileSync("tests/fixtures/gemini-usage-fixtures.json", "utf8")) as Record<string, unknown>;

function bookAt(root: string) {
  return openCallBook(root, "FIRST_LIGHT_DEMO", { totalUsd: "5.00000000", maxCalls: 5, maxPerCallUsd: null });
}

const reserveInput = {
  projectId: "FIRST_LIGHT_DEMO",
  workflowName: "character-design",
  workflowStep: "character_design",
  modelId: "gemini-nano-banana-3",
  targetKind: "character",
  targetId: "MIRA",
  attemptNo: 1,
  promptHash: createHash("sha256").update("portrait").digest("hex"),
  resolution: "1K",
  referenceImageCount: 0,
  quote,
};

test("usage-calculated cost is not labelled as an invoice", () => {
  const full = costFromActualUsage({
    catalog,
    modelId: "gemini-nano-banana-3",
    outputImageTokens: 1120,
    outputTextTokens: 0,
    thinkingTokens: 10,
    inputTokens: 100,
    inputImageTokens: null,
    inputTextTokens: null,
  });
  assert.equal(full.costStatus, "usage_calculated");
  assert.equal(full.note.includes("not an invoice"), true);
  assert.equal(full.finalUsd, "0.03382500");
});

test("official-shaped fixtures keep missing token metrics null", () => {
  const full = parseInteractionBody(fixtures.interactions_with_modality_details);
  assert.equal(full.usage?.outputImageTokens, 1120);
  assert.equal(full.usage?.inputImageTokens, 1120);
  assert.equal(full.usage?.thinkingTokens, 10);
  assert.equal(full.usage?.availability.thinking_tokens, "actual");
  const totalsOnly = parseInteractionBody(fixtures.interactions_totals_without_modality_split);
  assert.equal(totalsOnly.usage?.totalTokens, 2360);
  assert.equal(totalsOnly.usage?.outputImageTokens, null);
  assert.equal(totalsOnly.usage?.thinkingTokens, null);
  assert.equal(totalsOnly.usage?.availability.output_image_tokens, "unavailable");
  assert.equal(totalsOnly.usage?.availability.thinking_tokens, "unavailable");
  const absent = parseInteractionBody(fixtures.response_without_usage);
  assert.equal(absent.usage?.totalTokens, null);
  assert.equal(absent.usage?.outputImageTokens, null);
  assert.equal(absent.usage?.inputTokens, null);
  const priced = costFromActualUsage({
    catalog,
    modelId: "gemini-nano-banana-3",
    outputImageTokens: totalsOnly.usage?.outputImageTokens ?? null,
    outputTextTokens: totalsOnly.usage?.outputTextTokens ?? null,
    thinkingTokens: totalsOnly.usage?.thinkingTokens ?? null,
    inputTokens: totalsOnly.usage?.inputTokens ?? null,
    inputImageTokens: totalsOnly.usage?.inputImageTokens ?? null,
    inputTextTokens: totalsOnly.usage?.inputTextTokens ?? null,
  });
  assert.equal(priced.costStatus, "pending_reconciliation");
  assert.equal(priced.finalUsd, null);
});

test("unavailable token metrics are not displayed as zero", async () => {
  const root = mkdtempSync(join(tmpdir(), "eros-null-"));
  const book = bookAt(root);
  const call = await book.reserve(reserveInput);
  await book.markSubmitting(call.id);
  await book.markSubmitted(call.id);
  await book.settleSuccess(call.id, {
    costStatus: "estimated",
    actualFinalUsd: null,
    note: "no usage",
    usage: {
      totalTokens: 0,
      outputImageTokens: 0,
      availability: {
        total_tokens: "unavailable",
        output_image_tokens: "unavailable",
        input_text_tokens: "unavailable",
        thinking_tokens: "unavailable",
      },
    },
  });
  const row = generationRows(book, "FIRST_LIGHT_DEMO")[0]!;
  assert.equal(row.totalTokens, null);
  assert.equal(row.outputImageTokens, null);
  assert.equal(row.thinkingTokens, null);
  assert.equal(row.tokenAvailability, "unavailable");
  const csv = toCsv([row as unknown as Record<string, unknown>]);
  const [headerLine, valueLine] = csv.split("\n");
  const headers = headerLine!.split(",");
  const values = valueLine!.split(",");
  for (const name of ["inputTextTokens", "outputTextTokens", "inputImageTokens", "outputImageTokens", "thinkingTokens", "totalTokens"]) {
    assert.equal(values[headers.indexOf(name)], "", name);
  }
  assert.equal(projectReport(book, "FIRST_LIGHT_DEMO").providerReportedTokens, null);
  const missing = normalizeUsage(undefined);
  assert.equal(missing.totalTokens, null);
  assert.notEqual(missing.totalTokens, 0);
});

test("decimal pricing does not use binary floating point", () => {
  const fourK = quoteImageCall({ catalog, modelId: "gemini-nano-banana-3", imageSize: "4K", referenceImageCount: 0 });
  assert.equal(fourK.estimatedUsd, "0.11340000");
  assert.equal(formatUsd(parseUsd("0.10") + parseUsd("0.20")), "0.30000000");
  assert.equal(formatUsd(parseUsd("0.03360000") + parseUsd("0.03360000")), "0.06720000");
  const half = quoteImageCall({
    catalog: {
      currency: "USD",
      records: [{ ...catalog.records[0]!, accountDiscount: "0.5" }],
    },
    modelId: "gemini-nano-banana-3",
    imageSize: "1K",
    referenceImageCount: 0,
  });
  assert.equal(half.estimatedUsd, "0.01680000");
});

test("crash recovery keeps the reservation and does not start another paid call", async () => {
  const stages = ["reserved", "submitting", "submitted"] as const;
  for (const stage of stages) {
    const root = mkdtempSync(join(tmpdir(), "eros-crash-"));
    const book = bookAt(root);
    const call = await book.reserve(reserveInput);
    if (stage !== "reserved") await book.markSubmitting(call.id);
    if (stage === "submitted") await book.markSubmitted(call.id);
    const kept = book.get(call.id).reservedCostUsd;
    const restarted = bookAt(root);
    const quarantined = await restarted.quarantineUnresolved();
    assert.equal(quarantined.length, 1);
    assert.equal(quarantined[0]?.state, "needs_reconcile");
    assert.equal(quarantined[0]?.reservedCostUsd, kept);
    assert.equal(quarantined[0]?.finalCostUsd, null);
    assert.equal(restarted.remaining() < parseUsd("5.00000000"), true);
    let providerCalls = 0;
    const provider = {
      id: "nano-banana" as const,
      mock: false,
      modelId: "gemini-nano-banana-3",
      async generate() {
        providerCalls += 1;
        throw new ProviderError("provider", "must not run");
      },
    };
    await assert.rejects(() => restarted.reserve({ ...reserveInput, attemptNo: 2, promptHash: "different-prompt" }), (error: unknown) => error instanceof OpenReservationError);
    await assert.rejects(
      () => executePaidCall({
        book: restarted,
        provider,
        catalog,
        request: { prompt: "portrait", aspectRatio: "1:1", imageSize: "1K", mimeType: "image/png", references: [] },
        context: { projectId: "FIRST_LIGHT_DEMO", workflowName: "character-design", workflowStep: "character_design", targetKind: "character", targetId: "MIRA", attemptNo: 1, promptText: "portrait" },
      }),
      (error: unknown) => error instanceof OpenReservationError,
    );
    assert.equal(providerCalls, 0);
    const again = await bookAt(root).quarantineUnresolved();
    assert.equal(again.length, 0);
    assert.equal(bookAt(root).get(call.id).reservedCostUsd, kept);
  }
});

test("a settled ledger update is not reopened or duplicated", async () => {
  const root = mkdtempSync(join(tmpdir(), "eros-settled-"));
  const book = bookAt(root);
  const call = await book.reserve(reserveInput);
  await book.markSubmitting(call.id);
  await book.markSubmitted(call.id);
  await book.settleSuccess(call.id, {
    costStatus: "usage_calculated",
    actualFinalUsd: "0.03361500",
    note: "usage_calculated from fixture tokens",
    usage: { outputImageTokens: 1120, totalTokens: 1130, generatedImageCount: 1, availability: { output_image_tokens: "actual", total_tokens: "actual" } },
  });
  const restarted = bookAt(root);
  assert.equal((await restarted.quarantineUnresolved()).length, 0);
  assert.equal(restarted.get(call.id).costStatus, "usage_calculated");
  assert.equal(restarted.get(call.id).billingConfidence, "usage_calculated");
  assert.equal(restarted.list().length, 1);
  // A settled success does not block a later attempt for the same target (repair retries and re-runs of a
  // failed image are new paid calls). The later reservation is a separate row: the settled call is not reopened.
  const settledBefore = JSON.stringify(restarted.get(call.id));
  const next = await restarted.reserve({ ...reserveInput, attemptNo: 2 });
  assert.notEqual(next.id, call.id);
  assert.equal(JSON.stringify(restarted.get(call.id)), settledBefore);
  assert.equal(restarted.list().length, 2);
  // While that new reservation is open, a further reservation for the same target is still refused.
  await assert.rejects(() => restarted.reserve({ ...reserveInput, attemptNo: 3 }), (error: unknown) => error instanceof OpenReservationError);
  assert.equal(bookAt(root).list().length, 2);
});

test("a partial ledger write does not replace the last committed file", async () => {
  const root = mkdtempSync(join(tmpdir(), "eros-partial-"));
  const book = bookAt(root);
  await book.reserve(reserveInput);
  const path = join(root, "FIRST_LIGHT_DEMO", "provider_calls.json");
  writeFileSync(`${path}.999.tmp`, "{");
  const reloaded = bookAt(root);
  assert.equal(reloaded.list().length, 1);
  assert.equal(reloaded.list()[0]?.state, "reserved");
});

test("a lock left by a dead process can be reclaimed without dropping the ledger", () => {
  const root = mkdtempSync(join(tmpdir(), "eros-stale-"));
  const lockDir = join(root, "FIRST_LIGHT_DEMO", "provider_calls.json.lock");
  mkdirSync(lockDir, { recursive: true });
  writeFileSync(join(lockDir, "owner"), "99999999");
  assert.equal(reclaimStaleLock(lockDir), true);
  assert.equal(reclaimStaleLock(lockDir), false);
});

test("separate processes cannot reserve a second attempt while one is unresolved", async () => {
  const root = mkdtempSync(join(tmpdir(), "eros-mp-"));
  const run = (attempt: string) => new Promise<{ code: number; stdout: string }>((resolve, reject) => {
    const child = spawn(process.execPath, ["--experimental-strip-types", "src/cost/reserve-probe.ts", root, attempt], { cwd: process.cwd() });
    let stdout = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code: code ?? 1, stdout }));
  });
  const [first, second] = await Promise.all([run("1"), run("2")]);
  const codes = [first.code, second.code].sort();
  assert.deepEqual(codes, [0, 2]);
  const book = openCallBook(root, "PROBE", { totalUsd: "1.00000000", maxCalls: 5, maxPerCallUsd: null });
  assert.equal(book.list().length, 1);
  assert.equal(book.list()[0]?.reservedCostUsd, quote.reserveUsd);
});

test("failed billed calls stay in project spend and every report matches the ledger", async () => {
  const root = mkdtempSync(join(tmpdir(), "eros-spend-"));
  const book = bookAt(root);
  const success = await book.reserve(reserveInput);
  await book.markSubmitting(success.id);
  await book.markSubmitted(success.id);
  await book.settleSuccess(success.id, { costStatus: "estimated", actualFinalUsd: null, note: "estimate", usage: { generatedImageCount: 1 } });
  await book.attachAsset(success.id, "ast_ok", 1);
  const billed = await book.reserve({ ...reserveInput, workflowStep: "image_repair", attemptNo: 2, promptHash: "billed-attempt" });
  await book.markSubmitting(billed.id);
  await book.markSubmitted(billed.id);
  await book.settleFailure(billed.id, { state: "failed_billed", category: "provider", message: "billed" });
  const open = await book.reserve({ ...reserveInput, attemptNo: 3, promptHash: "open-attempt" });
  await book.markSubmitted(open.id);
  const report = projectReport(book, "FIRST_LIGHT_DEMO");
  const calls = book.list();
  assert.equal(report.projectSpendUsd, formatUsd(addUsd(calls.map(spendAmount))));
  assert.equal(report.projectSpendUsd, "0.06720000");
  assert.equal(report.averageCostPerAcceptedImageUsd, report.projectSpendUsd);
  assert.equal(report.failedBilledCalls, 1);
  assert.ok(parseUsd(report.projectSpendUsd) > parseUsd(report.estimatedOutstandingUsd));
  const identity = [
    report.remainingUsd,
    report.reservedUsd,
    report.estimatedOutstandingUsd,
    report.unreconciledUsd,
    report.invoiceConfirmedUsd,
    report.usageCalculatedUsd,
    report.failedBilledHeldUsd,
  ].map(parseUsd);
  assert.equal(formatUsd(addUsd(identity)), report.budgetUsd);
  const steps = stepReport(book, "FIRST_LIGHT_DEMO");
  assert.equal(formatUsd(addUsd(steps.map((step) => parseUsd(step.projectSpendUsd)))), report.projectSpendUsd);
  assert.equal(generationRows(book, "FIRST_LIGHT_DEMO").length, calls.length);
  assert.equal(report.calls, calls.length);
});
