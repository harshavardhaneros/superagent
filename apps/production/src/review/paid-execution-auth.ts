import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

export type PaidExecutionScope = "repair" | "generation" | "vision_qc";

export const PAID_CONFIRM_PHRASES: Record<PaidExecutionScope, string> = {
  repair: "AUTHORIZE PAID REPAIR",
  generation: "AUTHORIZE PAID GENERATION",
  vision_qc: "AUTHORIZE PAID VISION QC",
};

export interface PaidExecutionGrant {
  grantId: string;
  projectId: string;
  reviewer: string;
  scope: PaidExecutionScope;
  /** Repair slot `CHAR:view` when scope is repair */
  slotKey?: string;
  issuedAt: string;
  expiresAt: string;
  singleUse: boolean;
  consumedAt?: string;
  operationKey?: string;
}

export class PaidExecutionRefusal extends Error {
  readonly status = 403;
  constructor(message: string) {
    super(message);
    this.name = "PaidExecutionRefusal";
  }
}

function auditPath(projectDir: string): string {
  return join(projectDir, "paid-execution-audit.jsonl");
}

function writeAudit(projectDir: string, event: Record<string, unknown>): void {
  mkdirSync(projectDir, { recursive: true });
  appendFileSync(auditPath(projectDir), `${JSON.stringify({ ...event, at: new Date().toISOString() })}\n`);
}

/** In-memory grants for the review server session; persisted audit only (no auto-spend). */
export class PaidExecutionAuthRegistry {
  private readonly grants = new Map<string, PaidExecutionGrant>();
  private readonly repairInFlight = new Set<string>();
  private readonly projectDirFor: (projectId: string) => string;

  constructor(projectDirFor: (projectId: string) => string) {
    this.projectDirFor = projectDirFor;
  }

  issue(input: {
    projectId: string;
    reviewer: string;
    scope: PaidExecutionScope;
    confirmPhrase: string;
    slotKey?: string;
    ttlMs?: number;
  }): PaidExecutionGrant {
    const expected = PAID_CONFIRM_PHRASES[input.scope];
    if (input.confirmPhrase.trim() !== expected) {
      throw new PaidExecutionRefusal(`Confirm phrase must be exactly: ${expected}`);
    }
    if (!input.reviewer.trim() || input.reviewer.trim().length < 2) {
      throw new PaidExecutionRefusal("A reviewer name is required before paid execution is authorized.");
    }
    if (input.scope === "repair" && !input.slotKey) {
      throw new PaidExecutionRefusal("Repair authorization requires characterCode and view (slot).");
    }
    const ttlMs = input.ttlMs ?? 15 * 60 * 1000;
    const grant: PaidExecutionGrant = {
      grantId: `peg_${randomUUID()}`,
      projectId: input.projectId,
      reviewer: input.reviewer.trim(),
      scope: input.scope,
      slotKey: input.slotKey,
      issuedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + ttlMs).toISOString(),
      singleUse: true,
    };
    this.grants.set(grant.grantId, grant);
    writeAudit(this.projectDirFor(input.projectId), { event: "grant_issued", grant });
    return grant;
  }

  preflightRepair(projectId: string, slotKey: string): { authorized: boolean; inFlight: boolean } {
    return { authorized: false, inFlight: this.repairInFlight.has(`${projectId}:${slotKey}`) };
  }

  consumeForRepair(input: {
    projectId: string;
    grantId: string;
    reviewer: string;
    characterCode: string;
    view: string;
    operatorAck: boolean;
  }): PaidExecutionGrant {
    if (input.operatorAck !== true) {
      throw new PaidExecutionRefusal("Repair requires operatorAck: true from the Studio repair action.");
    }
    const slotKey = `${input.characterCode}:${input.view}`;
    const inFlightKey = `${input.projectId}:${slotKey}`;
    if (this.repairInFlight.has(inFlightKey)) {
      throw new PaidExecutionRefusal("A repair is already in progress for this view.");
    }
    const grant = this.validateGrant(input.grantId, input.projectId, "repair", input.reviewer);
    if (grant.slotKey && grant.slotKey !== slotKey) {
      throw new PaidExecutionRefusal(`This grant authorizes repair for ${grant.slotKey}, not ${slotKey}.`);
    }
    grant.consumedAt = new Date().toISOString();
    grant.operationKey = slotKey;
    this.repairInFlight.add(inFlightKey);
    writeAudit(this.projectDirFor(input.projectId), { event: "grant_consumed", grantId: grant.grantId, slotKey });
    return grant;
  }

  releaseRepair(projectId: string, characterCode: string, view: string): void {
    this.repairInFlight.delete(`${projectId}:${characterCode}:${view}`);
  }

  consumeForGeneration(input: { projectId: string; grantId: string; reviewer: string; operationKey: string }): PaidExecutionGrant {
    const grant = this.validateGrant(input.grantId, input.projectId, "generation", input.reviewer);
    grant.consumedAt = new Date().toISOString();
    grant.operationKey = input.operationKey;
    writeAudit(this.projectDirFor(input.projectId), { event: "grant_consumed", grantId: grant.grantId, operationKey: input.operationKey });
    return grant;
  }

  validateGrant(grantId: string, projectId: string, scope: PaidExecutionScope, reviewer: string): PaidExecutionGrant {
    const grant = this.grants.get(grantId);
    if (!grant) throw new PaidExecutionRefusal("Paid execution grant is missing or unknown.");
    if (grant.projectId !== projectId) throw new PaidExecutionRefusal("Grant project does not match this request.");
    if (grant.scope !== scope) throw new PaidExecutionRefusal(`Grant scope is ${grant.scope}, not ${scope}.`);
    if (grant.consumedAt) throw new PaidExecutionRefusal("This paid execution grant was already used.");
    if (Date.now() > Date.parse(grant.expiresAt)) throw new PaidExecutionRefusal("This paid execution grant has expired.");
    if (grant.reviewer !== reviewer.trim()) throw new PaidExecutionRefusal("Reviewer does not match the authorized operator.");
    return grant;
  }

  peek(grantId: string): PaidExecutionGrant | undefined {
    return this.grants.get(grantId);
  }
}