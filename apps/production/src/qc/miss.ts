import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

export interface QcMiss {
  assetId: string;
  packetId: string;
  item: string | null;
  description: string;
  cause: "checklist_design" | "reviewer_judgment" | "missing_measurement";
  correctiveAction: string;
  regressionTest: string;
  recordedAt: string;
}

/** Records a defect that passed QC. The lesson text stays out of this record. */
export function recordQcMiss(directory: string, miss: Omit<QcMiss, "recordedAt"> & { recordedAt?: string }): QcMiss {
  if (miss.description.trim().length < 8) throw new Error("A QC miss needs a description of the missed defect.");
  if (miss.correctiveAction.trim().length < 8) throw new Error("A QC miss needs a corrective action.");
  if (!miss.regressionTest.trim()) throw new Error("A QC miss needs a regression test reference.");
  if (!["checklist_design", "reviewer_judgment", "missing_measurement"].includes(miss.cause)) throw new Error("Unknown QC miss cause.");
  const record: QcMiss = { ...miss, item: miss.item, recordedAt: miss.recordedAt ?? new Date().toISOString() };
  mkdirSync(directory, { recursive: true });
  appendFileSync(join(directory, "qc-misses.jsonl"), `${JSON.stringify(record)}\n`);
  return record;
}
