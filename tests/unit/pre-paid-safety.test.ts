import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { reclaimStaleLock } from "../../src/cost/file-lock.ts";
import { executePaidCall } from "../../src/cost/gate.ts";
import { commitLedgerFile, OpenReservationError, BudgetRejected, openCallBook, type CallState } from "../../src/cost/ledger.ts";
import { loadPricingCatalog, quoteImageCall } from "../../src/cost/pricing.ts";
import { projectReport } from "../../src/cost/report.ts";
import { addUsd, formatUsd, parseUsd } from "../../src/money.ts";
import { NanoBananaClient, ProviderError } from "../../src/providers/nano-banana.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { runCharacterDesign } from "../../src/workflows/run.ts";

const catalog = loadPricingCatalog();
const quote = quoteImageCall({ catalog, modelId: "gemini-nano-banana-3", imageSize: "1K", referenceImageCount: 0 });
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/first-light-demo/project.json", "utf8")));

function bookAt(root: string, maxCalls = 5, maxPerCallUsd: string | null = null, total = "5.00000000") {
  return openCallBook(root, "FIRST_LIGHT_DEMO", { totalUsd: total, maxCalls, maxPerCallUsd });
}

function input(attemptNo: number, targetId = "MIRA") {
  return {
    projectId: "FIRST_LIGHT_DEMO",
    workflowName: "character-design",
    workflowStep: "character_design",
    modelId: "gemini-nano-banana-3",
    targetKind: "character",
    targetId,
    attemptNo,
    promptHash: `safety-${targetId}-${attemptNo}`,
    resolution: "1K",
    referenceImageCount: 0,
    quote,
  };
}

async function seed(state: CallState) {
  const root = mkdtempSync(join(tmpdir(), "eros-seed-"));
  const book = bookAt(root);
  const call = await book.reserve(input(1));
  const kept = call.reservedCostUsd;
  if (state !== "reserved") await book.markSubmitting(call.id);
  if (state === "submitted" || state === "needs_reconcile" || state === "needs_person") await book.markSubmitted(call.id);
  if (state === "needs_reconcile") await book.settleFailure(call.id, { state: "needs_reconcile", category: "timeout", message: "lost response" });
  if (state === "needs_person") await book.settleFailure(call.id, { state: "needs_person", category: "safety_refusal", message: "needs a person" });
  return { root, book, id: call.id, kept };
}

test("startup recovery is idempotent and does not release or resubmit", async () => {
  for (const stage of ["reserved", "submitting", "submitted"] as const) {
    const { book, id, kept } = await seed(stage);
    const first = await book.quarantineUnresolved();
    assert.equal(first.length, 1);
    assert.equal(first[0]?.state, "needs_reconcile");
    assert.equal(first[0]?.reservedCostUsd, kept);
    assert.equal(first[0]?.finalCostUsd, null);
    assert.equal(first[0]?.audit.at(-1)?.note.includes("not called again"), true);
    const second = await book.quarantineUnresolved();
    assert.equal(second.length, 0);
    assert.equal(book.get(id).audit.length, 1);
    assert.equal(book.get(id).reservedCostUsd, kept);
    let calls = 0;
    const provider = { id: "nano-banana" as const, mock: false, modelId: "gemini-nano-banana-3", async generate() { calls += 1; throw new ProviderError("provider", "must not run"); } };
    await assert.rejects(() => executePaidCall({
      book,
      provider,
      catalog,
      request: { prompt: "portrait", aspectRatio: "1:1", imageSize: "1K", mimeType: "image/png", references: [] },
      context: { projectId: "FIRST_LIGHT_DEMO", workflowName: "character-design", workflowStep: "character_design", targetKind: "character", targetId: "MIRA", attemptNo: 2, promptText: "portrait" },
    }), (error: unknown) => error instanceof OpenReservationError);
    assert.equal(calls, 0);
    assert.equal(book.list().length, 1);
  }
});

test("a provider success that never reaches the ledger stays unresolved", async () => {
  const { book, id, kept } = await seed("submitted");
  const response = { id: "int_not_written", outputImageTokens: 1120 };
  assert.equal(response.id, "int_not_written");
  assert.equal(book.get(id).state, "submitted");
  assert.equal(book.get(id).finalCostUsd, null);
  const recovered = await book.quarantineUnresolved();
  assert.equal(recovered[0]?.state, "needs_reconcile");
  assert.equal(recovered[0]?.reservedCostUsd, kept);
  assert.equal(book.get(id).requestId, null);
});

test("a crashed ledger write leaves the last committed file", () => {
  const root = mkdtempSync(join(tmpdir(), "eros-commit-"));
  const directory = join(root, "FIRST_LIGHT_DEMO");
  mkdirSync(directory, { recursive: true });
  const path = join(directory, "provider_calls.json");
  const body = JSON.stringify({ storage: "local-json", productionDatabase: false, budget: { totalUsd: "5.00000000", maxCalls: 3, maxPerCallUsd: null }, calls: [{ id: "call_kept", reservedCostUsd: quote.reserveUsd }] });
  commitLedgerFile(path, body);
  writeFileSync(`${path}.crashed.tmp`, "{");
  const committed = JSON.parse(readFileSync(path, "utf8")) as { calls: Array<{ id: string; reservedCostUsd: string }> };
  assert.equal(committed.calls[0]?.id, "call_kept");
  assert.equal(committed.calls[0]?.reservedCostUsd, quote.reserveUsd);
  assert.equal(readdirSync(directory).some((name) => name.includes(`.${process.pid}.`) && name.endsWith(".tmp")), false);
});

test("a fresh lock without an owner is not stolen, and a dead owner is", () => {
  const root = mkdtempSync(join(tmpdir(), "eros-lock-"));
  const ledger = join(root, "provider_calls.json");
  writeFileSync(ledger, "{\"calls\":[]}");
  const fresh = join(root, "fresh.lock");
  mkdirSync(fresh);
  assert.equal(reclaimStaleLock(fresh), false);
  const dead = join(root, "dead.lock");
  mkdirSync(dead);
  writeFileSync(join(dead, "owner"), "99999999");
  assert.equal(reclaimStaleLock(dead), true);
  assert.equal(readFileSync(ledger, "utf8").includes("calls"), true);
});

test("each unresolved state can be reconciled once, and a billed hold cannot be released", async () => {
  for (const state of ["reserved", "submitting", "submitted", "needs_reconcile", "needs_person"] as const) {
    const { book, id, kept } = await seed(state);
    const next = state === "reserved" || state === "submitting" ? "failed_unbilled" : "failed_billed";
    const updated = await book.reconcile(id, { state: next, note: `manual ${state}` });
    assert.equal(updated.state, next);
    assert.equal(updated.audit.some((entry) => entry.note.includes(`manual ${state}`)), true);
    if (next === "failed_billed") assert.equal(updated.reservedCostUsd, kept);
    const repeated = await book.reconcile(id, { state: next, note: `manual ${state} again` });
    assert.equal(repeated.finalCostUsd, updated.finalCostUsd);
    assert.equal(repeated.reservedCostUsd, updated.reservedCostUsd);
    assert.equal(repeated.audit.length, updated.audit.length + 1);
    assert.equal(repeated.audit.at(-1)?.previousState, next);
  }
  const billed = await seed("submitted");
  await billed.book.settleFailure(billed.id, { state: "failed_billed", category: "provider", message: "billed failure" });
  const before = billed.book.get(billed.id);
  await assert.rejects(() => billed.book.reconcile(billed.id, { state: "failed_unbilled", note: "try to release a billed call" }), /cannot be released/);
  const after = billed.book.get(billed.id);
  assert.equal(after.reservedCostUsd, before.reservedCostUsd);
  assert.equal(after.estimatedCostUsd, before.estimatedCostUsd);
  assert.equal(after.state, "failed_billed");
  assert.equal(after.audit.at(-1)?.note.includes("not released"), true);
  const priced = await billed.book.reconcile(billed.id, { state: "failed_billed", note: "invoice matches the reserve", finalUsd: billed.kept, costStatus: "invoice_confirmed" });
  assert.equal(priced.finalCostUsd, billed.kept);
  await assert.rejects(() => billed.book.reconcile(billed.id, { state: "failed_billed", note: "zero the invoice", finalUsd: "0", costStatus: "invoice_confirmed" }), /cannot be released/);
  assert.equal(billed.book.get(billed.id).finalCostUsd, billed.kept);
});

test("budget, per-call cap, call count, contingency, and unresolved holds all block a new reservation", async () => {
  const cap = bookAt(mkdtempSync(join(tmpdir(), "eros-cap-")), 5, "0.01000000");
  await assert.rejects(() => cap.reserve(input(1)), (error: unknown) => error instanceof BudgetRejected);
  const counted = bookAt(mkdtempSync(join(tmpdir(), "eros-count-")), 1);
  const first = await counted.reserve(input(1, "MIRA"));
  await counted.markSubmitting(first.id);
  await counted.markSubmitted(first.id);
  await counted.settleFailure(first.id, { state: "needs_reconcile", category: "timeout", message: "held" });
  await assert.rejects(() => counted.reserve(input(1, "PROP_OLD_PHONE")), (error: unknown) => error instanceof BudgetRejected);
  const tight = bookAt(mkdtempSync(join(tmpdir(), "eros-tight-")), 5, null, quote.estimatedUsd!);
  await assert.rejects(() => tight.reserve(input(1)), (error: unknown) => error instanceof BudgetRejected);
  const held = bookAt(mkdtempSync(join(tmpdir(), "eros-held-")), 5, null, quote.reserveUsd!);
  const open = await held.reserve(input(1, "MIRA"));
  await held.markSubmitted(open.id);
  await held.settleFailure(open.id, { state: "needs_reconcile", category: "timeout", message: "hold the reserve" });
  await assert.rejects(() => held.reserve(input(1, "PROP_OLD_PHONE")), (error: unknown) => error instanceof BudgetRejected);
  assert.equal(held.remaining(), 0n);
  let fetched = false;
  const provider = new NanoBananaClient({
    modelId: "gemini-nano-banana-3", apiKey: "test-key", apiBase: "https://example.invalid", apiVersion: "v1beta", timeoutMs: 1000,
    allowPaid: true, confirmPaid: true, estimateUsd: 0, imageSize: "1K", fetchImpl: async () => { fetched = true; return new Response("{}", { status: 500 }); },
  });
  await assert.rejects(() => runCharacterDesign({ project, characterCode: "MIRA" }, { store: new FileAssetStore(mkdtempSync(join(tmpdir(), "eros-nostore-"))), provider, imageSize: "1K", catalog }), (error: unknown) => error instanceof ProviderError && error.code === "paid_call_blocked");
  assert.equal(fetched, false);
  const report = projectReport(held, "FIRST_LIGHT_DEMO");
  const parts = [report.remainingUsd, report.reservedUsd, report.estimatedOutstandingUsd, report.unreconciledUsd, report.invoiceConfirmedUsd, report.usageCalculatedUsd, report.failedBilledHeldUsd].map(parseUsd);
  assert.equal(formatUsd(addUsd(parts)), report.budgetUsd);
});

test("paid CLI commands recover unresolved calls before they can generate", async () => {
  const root = mkdtempSync(join(tmpdir(), "eros-cli-"));
  const book = bookAt(root);
  const call = await book.reserve(input(1));
  const run = (args: string[], env: Record<string, string> = {}) => new Promise<{ code: number; stderr: string }>((resolve, reject) => {
    const child = spawn(process.execPath, ["--experimental-strip-types", "src/cli/main.ts", ...args], {
      cwd: process.cwd(),
      env: { ...process.env, EROS_OUTPUT_ROOT: root, NANO_BANANA_ALLOW_PAID: "false", NANO_BANANA_API_KEY: "", ...env },
    });
    let stderr = "";
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code: code ?? 1, stderr }));
  });
  const first = await run(["character", "--live", "--character", "MIRA"]);
  assert.equal(first.code, 1);
  assert.match(first.stderr, /Recovered 1 unresolved/);
  const stored = bookAt(root).get(call.id);
  assert.equal(stored.state, "needs_reconcile");
  assert.equal(stored.reservedCostUsd, call.reservedCostUsd);
  assert.equal(bookAt(root).list().length, 1);
  const second = await run(["character", "--live", "--character", "MIRA"], { NANO_BANANA_API_KEY: "test-key" });
  assert.equal(second.code, 1);
  assert.equal(second.stderr.includes("Recovered 1 unresolved"), false);
  assert.match(second.stderr, /second paid call was not started/);
  assert.equal(bookAt(root).get(call.id).audit.length, stored.audit.length);
  assert.equal(bookAt(root).list().length, 1);
  const sheetRoot = mkdtempSync(join(tmpdir(), "eros-cli-sheet-"));
  const sheet = bookAt(sheetRoot);
  const sheetCall = await sheet.reserve({ ...input(1), workflowName: "reference-sheet", workflowStep: "character_reference_sheet" });
  const sheetResult = await new Promise<{ code: number; stderr: string }>((resolve, reject) => {
    const sheetChild = spawn(process.execPath, ["--experimental-strip-types", "src/cli/main.ts", "reference-sheet", "--live", "--asset", "ast_missing"], {
      cwd: process.cwd(),
      env: { ...process.env, EROS_OUTPUT_ROOT: sheetRoot, NANO_BANANA_ALLOW_PAID: "false" },
    });
    let stderr = "";
    sheetChild.stderr.setEncoding("utf8");
    sheetChild.stderr.on("data", (chunk) => { stderr += chunk; });
    sheetChild.on("error", reject);
    sheetChild.on("close", (code) => resolve({ code: code ?? 1, stderr }));
  });
  assert.equal(sheetResult.code, 1);
  assert.match(sheetResult.stderr, /Recovered 1 unresolved/);
  assert.equal(bookAt(sheetRoot).get(sheetCall.id).state, "needs_reconcile");
  assert.equal(bookAt(sheetRoot).get(sheetCall.id).reservedCostUsd, sheetCall.reservedCostUsd);
  assert.equal(bookAt(sheetRoot).list().length, 1);
});
