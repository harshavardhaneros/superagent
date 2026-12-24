/**
 * The fix list: what attempt 2 is told. One imperative line per failed must-pass row, written by the QC
 * reviewer as `repair` ("Tara keeps both hands on the lever handle, eyes down; she does not turn"), stored
 * beside the picture in qc-repairs.json, and put at the TOP of the next prompt.
 *
 * Before this, the correction was the reviewer's evidence prose ("Expected … Observed … Correct: …,
 * advisory, acceptable") appended after a 1,500-word prompt; Nano Banana ignored most of it and frames
 * took 4 or more attempts (The Last Signal v2, 2026-12-23).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { QcReport } from "../schemas.ts";

const REPAIRS_FILE = "qc-repairs.json";

export function writeQcRepairs(projectDir: string, assetId: string, answers: Array<{ item: string; repair?: string }>): void {
  const repairs = Object.fromEntries(answers.filter((a) => a.repair && a.repair.trim().length >= 8).map((a) => [a.item, a.repair!.trim()]));
  if (!Object.keys(repairs).length) return;
  const dir = join(projectDir, "assets", assetId);
  if (!existsSync(dir)) return;
  writeFileSync(join(dir, REPAIRS_FILE), `${JSON.stringify(repairs, null, 2)}\n`);
}

export function readQcRepairs(projectDir: string, assetId: string): Record<string, string> {
  const path = join(projectDir, "assets", assetId, REPAIRS_FILE);
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) as Record<string, string> : {};
}

/** Must-pass rows the picture failed. Advisory rows never enter the fix list: they only add noise. */
export function failedMustPass(report: QcReport): QcReport["answers"] {
  return report.answers.filter((a) => a.mustPass && (a.answer === "fail" || a.answer === "not_visible"));
}

/** The reviewer's evidence reduced to what the picture must show: the "Expected" part, without "Observed". */
function expectedPart(evidence: string): string {
  const cleaned = evidence.replace(/^Borderline, judged only [\d.]+ sure: /, "");
  const expected = /Expected:?\s*(.+?)(?:\.\s*(?:Observed|Target|In the target|Here|But)\b|$)/is.exec(cleaned)?.[1];
  return (expected ?? cleaned).trim().replace(/\.$/, "");
}

export function fixLines(report: QcReport, repairs: Record<string, string>): string[] {
  return failedMustPass(report).map((row) => repairs[row.item] ?? `The picture must show: ${expectedPart(row.evidence)}.`);
}

/**
 * The block that goes first in the next prompt. `keep` names rows an earlier attempt failed and a later one
 * fixed, so they stay fixed.
 */
export function fixListBlock(lines: string[], keep: string[] = []): string {
  if (!lines.length) return "";
  return [
    "FIX FIRST. The previous picture got these wrong; this picture must get every one of them right, unmistakably:",
    ...lines.map((line, index) => `${index + 1}. ${line}`),
    keep.length ? `Also keep right what an earlier picture got wrong: ${keep.map((item) => item.replaceAll("_", " ")).join(", ")}.` : "",
    "Everything else as described below.",
  ].filter(Boolean).join("\n");
}
