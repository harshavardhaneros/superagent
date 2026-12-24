import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { worldHandoffSchema, type WorldHandoff } from "../../../../packages/contracts/src/world-handoff.ts";

export interface WorldHandoffValidationResult {
  ok: boolean;
  handoff?: WorldHandoff;
  errors: string[];
  expectedIds?: {
    handoffId: string;
    project: string;
    bibleRev: number;
    sha256: string;
  };
}

export function parseWorldHandoffJson(raw: unknown): WorldHandoffValidationResult {
  // Module 1 exports wrap the hand-off as { "handoff": { ... } } (The Last Signal, rev 15); rev57 was bare.
  const body = raw && typeof raw === "object" && !Array.isArray(raw) && "handoff" in raw && !("version" in raw)
    ? (raw as { handoff: unknown }).handoff
    : raw;
  const parsed = worldHandoffSchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
    };
  }
  return { ok: true, handoff: parsed.data, errors: [] };
}

export function loadWorldHandoffFromFile(path: string): WorldHandoffValidationResult {
  const raw = JSON.parse(readFileSync(path, "utf8")) as unknown;
  return parseWorldHandoffJson(raw);
}

export function assertHandoffIdentity(
  handoff: WorldHandoff,
  expected: { handoffId: string; project: string; bibleRev: number; sha256: string },
): string[] {
  const errors: string[] = [];
  if (handoff.handoff_id !== expected.handoffId) errors.push(`handoff_id mismatch`);
  if (handoff.project !== expected.project) errors.push(`project mismatch`);
  if (handoff.bible_rev !== expected.bibleRev) errors.push(`bible_rev mismatch`);
  if (handoff.sha256 !== expected.sha256) errors.push(`sha256 mismatch (package records world-bible digest from world stage)`);
  return errors;
}

/** HTML brief cross-check (structural counts only). */
export function crossCheckHtmlBrief(html: string, handoff: WorldHandoff): string[] {
  const issues: string[] = [];
  if (!html.includes(handoff.project)) issues.push("HTML missing project id");
  if (!html.includes(`rev ${handoff.bible_rev}`) && !html.includes(`bible_rev`)) issues.push("HTML missing bible revision");
  if (!html.includes("To confirm at G1 (161)")) issues.push("HTML missing 161 G1 confirmations marker");
  if (!html.includes("Characters (8)")) issues.push("HTML missing 8 characters marker");
  if (!html.includes("Scene keys (12)")) issues.push("HTML missing 12 scene keys marker");
  return issues;
}

export function handoffPackageDigest(handoff: WorldHandoff): string {
  return createHash("sha256").update(JSON.stringify(handoff.world)).digest("hex");
}

export type SourcedValue = {
  value: string;
  source: string;
  inferred: boolean;
  basis?: string;
  quote?: { page?: number; text?: string };
};

export function readSourced(field: unknown): SourcedValue | undefined {
  if (!field || typeof field !== "object") return undefined;
  const row = field as Record<string, unknown>;
  if (typeof row.value !== "string") return undefined;
  const source = typeof row.source === "string" ? row.source : "open";
  return {
    value: row.value,
    source,
    inferred: source === "inferred",
    basis: typeof row.basis === "string" ? row.basis : undefined,
    quote: row.quote && typeof row.quote === "object"
      ? {
        page: (row.quote as { page?: number }).page,
        text: (row.quote as { text?: string }).text,
      }
      : undefined,
  };
}