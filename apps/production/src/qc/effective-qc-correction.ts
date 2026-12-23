import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export interface EffectiveQcCorrection {
  correctionId: string;
  assetId: string;
  batchId: string;
  originalSubmissionId: string;
  originalServerVerdict: string;
  originalWorkflowState?: string | null;
  correctedEffectiveVerdict: string;
  correctedWorkflowState: string;
  reason: string;
  bugCode: "reference_mismatch" | "manual_adjudication" | "other";
  preservedOpusLiveJson: true;
  recordedAt: string;
  evidenceRef?: string;
}

export function effectiveQcCorrectionsPath(projectDir: string): string {
  return join(projectDir, "production-executions", "effective-qc-corrections.json");
}

export function readEffectiveQcCorrections(projectDir: string): EffectiveQcCorrection[] {
  const path = effectiveQcCorrectionsPath(projectDir);
  if (!existsSync(path)) return [];
  const parsed = JSON.parse(readFileSync(path, "utf8")) as { items?: EffectiveQcCorrection[] };
  return parsed.items ?? [];
}

export function effectiveCorrectionByAsset(projectDir: string): Map<string, EffectiveQcCorrection> {
  const map = new Map<string, EffectiveQcCorrection>();
  for (const row of readEffectiveQcCorrections(projectDir)) {
    const prev = map.get(row.assetId);
    if (!prev || row.recordedAt.localeCompare(prev.recordedAt) > 0) map.set(row.assetId, row);
  }
  return map;
}

export function appendEffectiveQcCorrections(projectDir: string, items: EffectiveQcCorrection[]): void {
  if (!items.length) return;
  const path = effectiveQcCorrectionsPath(projectDir);
  mkdirSync(join(projectDir, "production-executions"), { recursive: true });
  const existing = readEffectiveQcCorrections(projectDir);
  const seen = new Set(existing.map((r) => r.correctionId));
  const merged = [...existing];
  for (const item of items) {
    if (seen.has(item.correctionId)) continue;
    seen.add(item.correctionId);
    merged.push(item);
  }
  writeFileSync(path, JSON.stringify({ updatedAt: new Date().toISOString(), items: merged }, null, 2));
}