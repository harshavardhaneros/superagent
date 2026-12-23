import { randomUUID } from "node:crypto";
import { closeSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { addUsd, formatUsd, p90, parseUsd } from "../money.ts";
import { withFileLock } from "./file-lock.ts";
import type { TokenQuote } from "./pricing.ts";

export const CALL_STATES = [
  "reserved",
  "submitting",
  "submitted",
  "succeeded",
  "failed_unbilled",
  "failed_billed",
  "needs_reconcile",
  "needs_person",
] as const;

export type CallState = (typeof CALL_STATES)[number];
/** usage_calculated is rate-card math. invoice_confirmed is a person-attested invoice. */
export type CostStatus = "estimated" | "usage_calculated" | "invoice_confirmed" | "pending_reconciliation" | "unknown" | "not_metered";
export type BillingConfidence = "estimated" | "usage_calculated" | "invoice_confirmed" | "pending_reconciliation" | "unknown" | "not_metered";

export interface UsageSnapshot {
  inputTextTokens: number | null;
  outputTextTokens: number | null;
  inputImageTokens: number | null;
  outputImageTokens: number | null;
  thinkingTokens: number | null;
  otherTokens: number | null;
  totalTokens: number | null;
  referenceImageCount: number;
  generatedImageCount: number;
  storedImageCount: number;
  availability: Record<string, "actual" | "estimated" | "unavailable">;
  raw: Record<string, unknown> | null;
}

export interface AuditEntry {
  at: string;
  note: string;
  previousState: CallState;
  previousFinalUsd: string | null;
}

export interface ProviderCall {
  id: string;
  projectId: string;
  workflowName: string;
  workflowStep: string;
  assetId: string | null;
  characterId: string | null;
  sceneId: string | null;
  provider: "nano-banana" | "gemini-vision";
  modelId: string;
  targetKind: string;
  targetId: string;
  attemptNo: number;
  requestId: string | null;
  externalTaskId: string | null;
  promptHash: string;
  state: CallState;
  startedAt: string;
  submittedAt: string | null;
  completedAt: string | null;
  durationMs: number | null;
  errorCategory: string | null;
  errorMessage: string | null;
  billingConfidence: BillingConfidence;
  usage: UsageSnapshot;
  estimatedCostUsd: string | null;
  finalCostUsd: string | null;
  reservedCostUsd: string;
  currency: "USD";
  billingUnit: string | null;
  billingQuantity: number | null;
  pricingVersion: string | null;
  accountDiscount: string | null;
  costStatus: CostStatus;
  resolution: string;
  /** Modality split of a usage_calculated total. An estimate does not fill this. */
  costParts?: { inputUsd: string; outputTextUsd: string; outputImageUsd: string; totalUsd: string } | null;
  modelVersion?: string | null;
  finishReason?: string | null;
  httpStatus?: number | null;
  audit: AuditEntry[];
}

export interface BudgetPolicy {
  totalUsd: string;
  maxCalls: number;
  maxPerCallUsd: string | null;
}

interface BookFile {
  storage: "local-json";
  productionDatabase: false;
  budget: BudgetPolicy;
  calls: ProviderCall[];
}

export interface ReserveInput {
  projectId: string;
  workflowName: string;
  workflowStep: string;
  characterId?: string;
  sceneId?: string;
  assetId?: string;
  provider?: ProviderCall["provider"];
  modelId: string;
  targetKind: string;
  targetId: string;
  attemptNo: number;
  promptHash: string;
  resolution: string;
  referenceImageCount: number;
  quote: TokenQuote;
}

export class BudgetRejected extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BudgetRejected";
  }
}

export class OpenReservationError extends Error {
  readonly existingCallId: string;
  constructor(existingCallId: string) {
    super(`Unresolved reservation ${existingCallId} still holds budget. A second paid call was not started.`);
    this.name = "OpenReservationError";
    this.existingCallId = existingCallId;
  }
}

const OPEN_STATES: CallState[] = ["reserved", "submitting", "submitted", "needs_reconcile", "needs_person"];
const SETTLED_COSTS: CostStatus[] = ["usage_calculated", "invoice_confirmed"];

function emptyUsage(referenceImageCount: number, availability: UsageSnapshot["availability"]): UsageSnapshot {
  return {
    inputTextTokens: null,
    outputTextTokens: null,
    inputImageTokens: null,
    outputImageTokens: null,
    thinkingTokens: null,
    otherTokens: null,
    totalTokens: null,
    referenceImageCount,
    generatedImageCount: 0,
    storedImageCount: 0,
    availability,
    raw: null,
  };
}

export function heldAmount(call: ProviderCall): bigint {
  if (call.state === "failed_unbilled" || call.costStatus === "not_metered") return 0n;
  if (call.costStatus === "usage_calculated" || call.costStatus === "invoice_confirmed") return 0n;
  if (call.state === "failed_billed") return parseUsd(call.reservedCostUsd);
  if (call.state === "succeeded") return parseUsd(call.estimatedCostUsd ?? call.reservedCostUsd);
  if (OPEN_STATES.includes(call.state)) return parseUsd(call.reservedCostUsd);
  return 0n;
}

export function invoiceAmount(call: ProviderCall): bigint {
  if (call.costStatus !== "invoice_confirmed" || !call.finalCostUsd) return 0n;
  if (call.state === "succeeded" || call.state === "failed_billed") return parseUsd(call.finalCostUsd);
  return 0n;
}

/** Kept for callers that mean an invoice, not a rate-card calculation. */
export function confirmedAmount(call: ProviderCall): bigint {
  return invoiceAmount(call);
}

export function usageCalculatedAmount(call: ProviderCall): bigint {
  if (call.costStatus !== "usage_calculated" || !call.finalCostUsd) return 0n;
  if (call.state === "succeeded" || call.state === "failed_billed") return parseUsd(call.finalCostUsd);
  return 0n;
}

/** Money the project treats as spent. Unresolved reservations stay held and are not included. */
export function spendAmount(call: ProviderCall): bigint {
  if (call.state === "failed_unbilled" || call.costStatus === "not_metered") return 0n;
  if (SETTLED_COSTS.includes(call.costStatus) && call.finalCostUsd && (call.state === "succeeded" || call.state === "failed_billed")) {
    return parseUsd(call.finalCostUsd);
  }
  if (call.state === "failed_billed") {
    if (call.estimatedCostUsd) return parseUsd(call.estimatedCostUsd);
    return parseUsd(call.reservedCostUsd);
  }
  if (call.state === "succeeded" && (call.costStatus === "estimated" || call.costStatus === "pending_reconciliation") && call.estimatedCostUsd) return parseUsd(call.estimatedCostUsd);
  return 0n;
}

export function countsAsPaidAttempt(call: ProviderCall): boolean {
  return call.submittedAt !== null && call.costStatus !== "not_metered";
}

export class ProviderCallBook {
  private chain: Promise<void> = Promise.resolve();
  private state: BookFile;
  private filePath?: string;
  private persist?: (state: BookFile) => void;
  constructor(state: BookFile, persist?: (state: BookFile) => void, filePath?: string) {
    this.state = state;
    this.persist = persist;
    this.filePath = filePath;
  }

  static memory(budget: BudgetPolicy): ProviderCallBook {
    return new ProviderCallBook({ storage: "local-json", productionDatabase: false, budget, calls: [] });
  }

  private lock<T>(fn: () => T): Promise<T> {
    const run = this.chain.then(() => {
      if (!this.filePath) return fn();
      const lockDir = `${this.filePath}.lock`;
      return withFileLock(lockDir, () => {
        this.reload();
        return fn();
      });
    });
    this.chain = run.then(() => undefined, () => undefined);
    return run;
  }

  private reload(): void {
    if (!this.filePath || !existsSync(this.filePath)) return;
    this.state = JSON.parse(readFileSync(this.filePath, "utf8")) as BookFile;
  }

  private save(): void {
    this.persist?.(this.state);
  }

  get budget(): BudgetPolicy {
    return this.state.budget;
  }

  list(): ProviderCall[] {
    return this.state.calls.map((call) => structuredClone(call));
  }

  get(id: string): ProviderCall {
    const call = this.state.calls.find((item) => item.id === id);
    if (!call) throw new Error(`Provider call ${id} was not found.`);
    return structuredClone(call);
  }

  remaining(): bigint {
    const held = addUsd(this.state.calls.map(heldAmount));
    const invoiced = addUsd(this.state.calls.map(invoiceAmount));
    const calculated = addUsd(this.state.calls.map(usageCalculatedAmount));
    return parseUsd(this.state.budget.totalUsd) - held - invoiced - calculated;
  }

  paidAttempts(): number {
    return this.state.calls.filter(countsAsPaidAttempt).length;
  }

  reserve(input: ReserveInput): Promise<ProviderCall> {
    return this.lock(() => {
      if (!input.quote.available || !input.quote.reserveUsd || !input.quote.estimatedUsd) {
        throw new BudgetRejected(input.quote.reason ?? "Pricing is not verified, so the paid call was not reserved.");
      }
      const reserve = parseUsd(input.quote.reserveUsd);
      if (this.state.budget.maxPerCallUsd && reserve > parseUsd(this.state.budget.maxPerCallUsd)) {
        throw new BudgetRejected(`Estimated reserve ${input.quote.reserveUsd} USD exceeds the per-call cap ${this.state.budget.maxPerCallUsd} USD.`);
      }
      if (this.paidAttempts() >= this.state.budget.maxCalls) {
        throw new BudgetRejected(`Paid call cap reached: ${this.paidAttempts()} of ${this.state.budget.maxCalls}.`);
      }
      const blocking = this.state.calls.find((call) => {
        if (call.projectId !== input.projectId || call.workflowStep !== input.workflowStep || call.targetId !== input.targetId) return false;
        // Only in-flight reservations block; settled successes must not block repair retries or fresh revisions.
        return OPEN_STATES.includes(call.state);
      });
      if (blocking) throw new OpenReservationError(blocking.id);
      if (reserve > this.remaining()) {
        throw new BudgetRejected(`Budget exceeded. Reserve ${input.quote.reserveUsd} USD, remaining ${formatUsd(this.remaining())} USD.`);
      }
      const now = new Date().toISOString();
      const call: ProviderCall = {
        id: randomUUID(),
        projectId: input.projectId,
        workflowName: input.workflowName,
        workflowStep: input.workflowStep,
        assetId: input.assetId ?? null,
        characterId: input.characterId ?? null,
        sceneId: input.sceneId ?? null,
        provider: input.provider ?? "nano-banana",
        modelId: input.modelId,
        targetKind: input.targetKind,
        targetId: input.targetId,
        attemptNo: input.attemptNo,
        requestId: null,
        externalTaskId: null,
        promptHash: input.promptHash,
        state: "reserved",
        startedAt: now,
        submittedAt: null,
        completedAt: null,
        durationMs: null,
        errorCategory: null,
        errorMessage: null,
        billingConfidence: "estimated",
        usage: emptyUsage(input.referenceImageCount, {
          output_image_tokens: "estimated",
          input_image_tokens: input.quote.inputImageTokenKind === "documented_default" ? "estimated" : "unavailable",
          input_text_tokens: "unavailable",
          thinking_tokens: "unavailable",
        }),
        estimatedCostUsd: input.quote.estimatedUsd,
        finalCostUsd: null,
        reservedCostUsd: input.quote.reserveUsd,
        currency: "USD",
        billingUnit: input.quote.billingUnit,
        billingQuantity: input.quote.billingQuantity,
        pricingVersion: input.quote.pricingVersion ?? null,
        accountDiscount: input.quote.accountDiscount,
        costStatus: "estimated",
        resolution: input.resolution,
        audit: [],
      };
      this.state.calls.push(call);
      this.save();
      return structuredClone(call);
    });
  }

  markSubmitting(id: string): Promise<ProviderCall> {
    return this.transition(id, "submitting");
  }

  markSubmitted(id: string): Promise<ProviderCall> {
    return this.lock(() => {
      const call = this.must(id);
      call.state = "submitted";
      call.submittedAt = new Date().toISOString();
      this.save();
      return structuredClone(call);
    });
  }

  attachAsset(id: string, assetId: string, storedImageCount: number): Promise<void> {
    return this.lock(() => {
      const call = this.must(id);
      call.assetId = assetId;
      call.usage.storedImageCount = storedImageCount;
      this.save();
    });
  }

  settleSuccess(id: string, input: { requestId?: string; usage: Partial<UsageSnapshot>; actualFinalUsd: string | null; costStatus: CostStatus; note: string; costParts?: ProviderCall["costParts"]; modelVersion?: string | null; finishReason?: string | null; httpStatus?: number | null }): Promise<ProviderCall> {
    return this.lock(() => {
      const call = this.must(id);
      const now = new Date().toISOString();
      call.state = "succeeded";
      call.completedAt = now;
      call.durationMs = Date.parse(now) - Date.parse(call.startedAt);
      call.requestId = input.requestId ?? null;
      call.externalTaskId = input.requestId ?? null;
      call.usage = { ...call.usage, ...input.usage, raw: input.usage.raw ?? call.usage.raw };
      call.costStatus = input.costStatus;
      const settled = input.costStatus === "usage_calculated" || input.costStatus === "invoice_confirmed";
      call.finalCostUsd = settled ? input.actualFinalUsd : null;
      call.costParts = settled ? input.costParts ?? null : null;
      call.modelVersion = input.modelVersion ?? call.modelVersion ?? null;
      call.finishReason = input.finishReason ?? null;
      call.httpStatus = input.httpStatus ?? null;
      call.billingConfidence = input.costStatus === "invoice_confirmed" ? "invoice_confirmed" : input.costStatus === "usage_calculated" ? "usage_calculated" : input.costStatus === "pending_reconciliation" ? "pending_reconciliation" : input.costStatus === "unknown" ? "unknown" : "estimated";
      if (!settled) call.reservedCostUsd = call.estimatedCostUsd ?? call.reservedCostUsd;
      call.audit.push({ at: now, note: input.note, previousState: "submitted", previousFinalUsd: null });
      this.save();
      return structuredClone(call);
    });
  }

  /** Fills a succeeded call from usage that was already stored. It does not call the provider. */
  applyStoredUsage(id: string, input: { usage: Partial<UsageSnapshot>; costStatus: CostStatus; actualFinalUsd: string | null; costParts?: ProviderCall["costParts"]; note: string }): Promise<ProviderCall> {
    return this.lock(() => {
      const call = this.must(id);
      if (call.state !== "succeeded" || call.costStatus !== "pending_reconciliation") {
        throw new Error(`Stored usage can be applied only to a succeeded call still pending reconciliation. ${id} is ${call.state} ${call.costStatus}.`);
      }
      const previousFinal = call.finalCostUsd;
      call.usage = { ...call.usage, ...input.usage, raw: input.usage.raw ?? call.usage.raw };
      call.costStatus = input.costStatus;
      const settled = input.costStatus === "usage_calculated";
      call.finalCostUsd = settled ? input.actualFinalUsd : null;
      call.costParts = settled ? input.costParts ?? null : null;
      call.billingConfidence = settled ? "usage_calculated" : "pending_reconciliation";
      if (settled && call.finalCostUsd) call.reservedCostUsd = call.finalCostUsd;
      call.audit.push({ at: new Date().toISOString(), note: input.note, previousState: call.state, previousFinalUsd: previousFinal });
      this.save();
      return structuredClone(call);
    });
  }

  settleFailure(id: string, input: { state: "failed_unbilled" | "failed_billed" | "needs_reconcile" | "needs_person"; category: string; message: string; requestId?: string }): Promise<ProviderCall> {
    return this.lock(() => {
      const call = this.must(id);
      const previous = call.state;
      const now = new Date().toISOString();
      call.state = input.state;
      call.completedAt = now;
      call.durationMs = Date.parse(now) - Date.parse(call.startedAt);
      call.errorCategory = input.category;
      call.errorMessage = sanitizeError(input.message);
      call.requestId = input.requestId ?? call.requestId;
      const safeMessage = call.errorMessage;
      if (input.state === "failed_unbilled") {
        call.reservedCostUsd = "0.00000000";
        call.billingConfidence = "not_metered";
        call.costStatus = "not_metered";
        call.finalCostUsd = "0.00000000";
      } else if (input.state === "needs_reconcile" || input.state === "needs_person") {
        call.billingConfidence = "pending_reconciliation";
        call.costStatus = "pending_reconciliation";
        call.finalCostUsd = null;
      } else {
        call.billingConfidence = "unknown";
        call.costStatus = "unknown";
        call.finalCostUsd = null;
      }
      call.audit.push({ at: now, note: safeMessage ?? "", previousState: previous, previousFinalUsd: null });
      this.save();
      return structuredClone(call);
    });
  }

  reconcile(id: string, input: { state: CallState; note: string; finalUsd?: string; costStatus?: CostStatus }): Promise<ProviderCall> {
    return this.lock(() => {
      const call = this.must(id);
      const previous = call.state;
      const previousFinal = call.finalCostUsd;
      const previousReserved = call.reservedCostUsd;
      const now = new Date().toISOString();
      if (!input.note.trim()) throw new Error("Reconciliation requires a note.");
      const note = sanitizeError(input.note);
      if (input.finalUsd && input.costStatus !== "invoice_confirmed" && input.costStatus !== "usage_calculated") {
        throw new Error("A dollar amount needs costStatus usage_calculated or invoice_confirmed. An invoice is never implied.");
      }
      const nextFinal = input.finalUsd === undefined ? null : parseUsd(input.finalUsd);
      if (wouldReleaseBilledCost(call, input.state, nextFinal)) {
        call.audit.push({ at: now, note: `Rejected reconciliation: a billed cost was not released. ${note}`, previousState: previous, previousFinalUsd: previousFinal });
        this.save();
        throw new Error("A billed reservation cannot be released.");
      }
      const sameFinal = nextFinal === null || call.finalCostUsd === formatUsd(nextFinal);
      const sameStatus = input.costStatus === undefined || call.costStatus === input.costStatus;
      if (call.state === input.state && sameFinal && sameStatus) {
        call.audit.push({ at: now, note: `Repeated reconciliation made no money change. ${note}`, previousState: previous, previousFinalUsd: previousFinal });
        this.save();
        return structuredClone(call);
      }
      call.state = input.state;
      if (nextFinal !== null && input.costStatus) {
        call.finalCostUsd = formatUsd(nextFinal);
        call.costStatus = input.costStatus;
        call.billingConfidence = input.costStatus === "invoice_confirmed" ? "invoice_confirmed" : "usage_calculated";
        call.reservedCostUsd = call.finalCostUsd;
      }
      call.audit.push({ at: now, note, previousState: previous, previousFinalUsd: previousFinal });
      if (call.reservedCostUsd !== previousReserved || call.finalCostUsd !== previousFinal) {
        call.audit[call.audit.length - 1]!.note = `${note} Reserved ${previousReserved} USD, final ${previousFinal ?? "null"} USD.`;
      }
      this.save();
      return structuredClone(call);
    });
  }

  quarantineUnresolved(): Promise<ProviderCall[]> {
    return this.lock(() => {
      const changed: ProviderCall[] = [];
      for (const call of this.state.calls) {
        if (call.state !== "reserved" && call.state !== "submitting" && call.state !== "submitted") continue;
        const previous = call.state;
        const kept = call.reservedCostUsd;
        call.state = "needs_reconcile";
        call.billingConfidence = "pending_reconciliation";
        call.costStatus = "pending_reconciliation";
        call.finalCostUsd = null;
        call.reservedCostUsd = kept;
        call.audit.push({
          at: new Date().toISOString(),
          note: "Restart found an unfinished call. The reservation was kept and the provider was not called again.",
          previousState: previous,
          previousFinalUsd: null,
        });
        changed.push(structuredClone(call));
      }
      if (changed.length) this.save();
      return changed;
    });
  }

  private transition(id: string, state: CallState): Promise<ProviderCall> {
    return this.lock(() => {
      const call = this.must(id);
      call.state = state;
      this.save();
      return structuredClone(call);
    });
  }

  private must(id: string): ProviderCall {
    const call = this.state.calls.find((item) => item.id === id);
    if (!call) throw new Error(`Provider call ${id} was not found.`);
    return call;
  }
}

export function openCallBook(root: string, projectId: string, budget: BudgetPolicy): ProviderCallBook {
  const path = join(root, projectId, "provider_calls.json");
  mkdirSync(dirname(path), { recursive: true });
  const state: BookFile = existsSync(path)
    ? (JSON.parse(readFileSync(path, "utf8")) as BookFile)
    : { storage: "local-json", productionDatabase: false, budget, calls: [] };
  return new ProviderCallBook(state, (next) => {
    commitLedgerFile(path, JSON.stringify(next, null, 2));
  }, path);
}

/** Writes a temp file, fsyncs it, renames it over the ledger, then fsyncs the directory when the filesystem allows it. */
export function commitLedgerFile(path: string, body: string): void {
  const temporary = `${path}.${process.pid}.${randomUUID()}.tmp`;
  const fd = openSync(temporary, "w");
  try {
    const data = Buffer.from(body);
    let offset = 0;
    while (offset < data.length) offset += writeSync(fd, data, offset);
    fsyncSync(fd);
  } catch (error) {
    closeSync(fd);
    throw error;
  }
  closeSync(fd);
  renameSync(temporary, path);
  fsyncDirectory(dirname(path));
}

function fsyncDirectory(directory: string): void {
  let fd: number | undefined;
  try {
    fd = openSync(directory, "r");
    fsyncSync(fd);
  } catch {
    // Directory fsync is not supported on every filesystem. The file fsync and rename already published the ledger.
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

function wouldReleaseBilledCost(call: ProviderCall, nextState: CallState, nextFinal: bigint | null): boolean {
  const settled = (call.costStatus === "invoice_confirmed" || call.costStatus === "usage_calculated") && call.finalCostUsd ? parseUsd(call.finalCostUsd) : null;
  const billed = call.state === "failed_billed" || (settled !== null && settled > 0n);
  if (!billed) return false;
  if (nextState === "failed_unbilled") return true;
  if (nextFinal === 0n) return true;
  if (settled !== null && nextFinal !== null && nextFinal < settled) return true;
  return false;
}

export function g2Allowance(calls: ProviderCall[], quote: TokenQuote, remaining: bigint, category: { modelId: string; resolution: string }): { allowed: boolean; basis: "p90" | "conservative_pricing"; amountUsd: string; sampleSize: number } {
  const same = calls.filter((call) => call.modelId === category.modelId && call.resolution === category.resolution && call.state === "succeeded" && (call.finalCostUsd || call.estimatedCostUsd));
  const amounts = same.map((call) => parseUsd((call.finalCostUsd ?? call.estimatedCostUsd) as string));
  const useHistory = amounts.length >= 5;
  const base = useHistory ? p90(amounts)! : parseUsd(quote.estimatedUsd ?? "0");
  const withContingency = applyContingency(base);
  return {
    allowed: quote.available && withContingency <= remaining,
    basis: useHistory ? "p90" : "conservative_pricing",
    amountUsd: formatUsd(withContingency),
    sampleSize: useHistory ? amounts.length : 0,
  };
}

function applyContingency(value: bigint): bigint {
  return (value * 12_000n) / 10_000n;
}

export function sanitizeError(message: string): string {
  return message.replace(/AIza[\w-]*/g, "[redacted]").replace(/x-goog-api-key[^\s]*/gi, "[redacted]").slice(0, 400);
}
