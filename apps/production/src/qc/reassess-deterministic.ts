import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ProjectFixture } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { promoteAuthoritativeQc } from "./authoritative-qc.ts";
import { assessStoredImage } from "./enforce.ts";
import { qcApprovedReferences } from "./tll-canonical-design.ts";

/**
 * Re-runs CPU technical QC and merges prior visual answers from the stored report.
 * Does not call paid vision. Preserves placeholder qc.json; writes authoritative promotion when verdict changes.
 */
export function reassessDeterministicAuthoritativeQc(
  store: FileAssetStore,
  project: ProjectFixture,
  assetId: string,
  promotedBy: string,
  reason: string,
) {
  const asset = store.getAsset(project.projectId, assetId);
  const bytes = readFileSync(join(store.projectDir(project.projectId), "assets", assetId, "image.png"));
  const placeholderPath = join(store.projectDir(project.projectId), "assets", assetId, "qc.json");
  const prior = JSON.parse(readFileSync(placeholderPath, "utf8")) as { answers: Array<{ item: string; answer: string; evidence: string; confidence?: number }> };
  const semanticAnswers = prior.answers
    .filter((row) => !["image_readable", "aspect_ratio", "not_blank", "no_unwanted_text", "no_watermark", "colour_match", "format"].includes(row.item))
    .filter((row) => row.answer === "pass" || row.answer === "fail" || row.answer === "not_visible")
    .map((row) => ({
      item: row.item,
      answer: row.answer as "pass" | "fail" | "not_visible",
      evidence: row.evidence,
      confidence: row.confidence ?? 0.9,
    }));
  const promptText = readFileSync(join(store.projectDir(project.projectId), "assets", assetId, "prompt.txt"), "utf8");
  const refs = qcApprovedReferences(store, project.projectId, asset);
  const assessed = assessStoredImage({
    asset,
    bytes,
    project,
    aspectRatio: project.filmStyle.portraitAspectRatio ?? "3:4",
    referenceView: asset.view,
    references: refs,
    generationPrompt: promptText,
    semanticAnswers,
    semanticRuntimeReady: semanticAnswers.length > 0,
  });
  return promoteAuthoritativeQc(store, {
    projectId: project.projectId,
    assetId,
    report: assessed.report,
    evaluation: assessed.evaluation,
    promotedBy,
    reason,
    source: {
      kind: "policy_reassessment",
      packetId: assessed.evaluation.packetId,
    },
  });
}