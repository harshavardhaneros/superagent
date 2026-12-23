import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ProjectFixture } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { promoteAuthoritativeQc } from "./authoritative-qc.ts";
import { assessStoredImage } from "./enforce.ts";

export interface SupplementalVisionRow {
  assetId: string;
  view?: string;
  requestedModel?: string;
  modelVersion?: string | null;
  packetId?: string;
  verdict?: string;
  workflowState?: string;
}

export function supplementalVisionRawPath(projectDir: string, assetId: string): string | null {
  const path = join(projectDir, "qc-vision-raw-reference-3.1-pro", `${assetId}.json`);
  return existsSync(path) ? path : null;
}

export function readSupplementalVisionHint(projectDir: string, assetId: string): {
  available: boolean;
  markSide?: { answer: string; evidence: string };
  checks: Array<{ item: string; answer: string; evidence: string }>;
} | null {
  const path = supplementalVisionRawPath(projectDir, assetId);
  if (!path) return null;
  const checks = parseSupplementalChecks(path);
  const mark = checks.find((c) => c.item === "mark_side");
  return {
    available: true,
    markSide: mark ? { answer: mark.answer, evidence: mark.evidence } : undefined,
    checks: checks.map((c) => ({ item: c.item, answer: c.answer, evidence: c.evidence })),
  };
}

export function parseSupplementalChecks(rawPath: string): Array<{ item: string; answer: "pass" | "fail" | "not_visible"; evidence: string; confidence: number }> {
  const raw = JSON.parse(readFileSync(rawPath, "utf8")) as { candidates: Array<{ content: { parts: Array<{ text: string }> } }> };
  const text = raw.candidates[0]!.content.parts[0]!.text;
  return JSON.parse(text).checks as Array<{ item: string; answer: "pass" | "fail" | "not_visible"; evidence: string; confidence: number }>;
}

/** Re-assesses supplemental vision answers with the current checklist policy and promotes if validation succeeds. */
export function promoteSupplementalVisionQc(
  store: FileAssetStore,
  input: {
    project: ProjectFixture;
    projectId: string;
    assetId: string;
    supplementalSummaryPath: string;
    rawResponsePath: string;
    promotedBy: string;
    reason: string;
  },
): ReturnType<typeof promoteAuthoritativeQc> {
  const summary = JSON.parse(readFileSync(input.supplementalSummaryPath, "utf8")) as { results: SupplementalVisionRow[]; model?: string };
  const row = summary.results.find((item) => item.assetId === input.assetId);
  if (!row) throw new Error(`No supplemental row for ${input.assetId}.`);
  const asset = store.getAsset(input.projectId, input.assetId);
  const parentId = asset.parentAssetId ?? asset.referenceAssetIds[0];
  if (!parentId) throw new Error("Missing parent design reference.");
  const parent = store.getAsset(input.projectId, parentId);
  const bytes = store.readBytes(asset);
  const prompt = readFileSync(join(store.projectDir(input.projectId), "assets", input.assetId, "prompt.txt"), "utf8");
  const checks = parseSupplementalChecks(input.rawResponsePath);
  const refs = [{
    assetId: parent.assetId,
    sha256: parent.sha256,
    role: "character_identity" as const,
    approved: parent.approval.state === "approved",
    lineage: parent.lineage,
    deliverableType: parent.deliverableType,
    view: parent.view,
  }];
  const assessed = assessStoredImage({
    asset,
    bytes,
    project: input.project,
    aspectRatio: "3:4",
    references: refs,
    referenceView: asset.view,
    generationPrompt: prompt,
    semanticAnswers: checks,
    semanticRuntimeReady: true,
  });
  return promoteAuthoritativeQc(store, {
    projectId: input.projectId,
    assetId: input.assetId,
    report: assessed.report,
    evaluation: assessed.evaluation,
    promotedBy: input.promotedBy,
    reason: input.reason,
    source: {
      kind: "supplemental_vision",
      supplementalSummaryPath: input.supplementalSummaryPath,
      rawResponsePath: input.rawResponsePath,
      model: summary.model ?? row.requestedModel,
      modelVersion: row.modelVersion ?? undefined,
      packetId: assessed.packet.packetId,
    },
  });
}