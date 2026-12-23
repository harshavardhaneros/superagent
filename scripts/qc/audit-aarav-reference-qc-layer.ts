/**
 * Offline audit of Aarav reference-view QC inputs vs stored/supplemental reviewer output.
 * Does not call Gemini or mutate assets.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { buildImageChecklist } from "../../src/qc/checklist-v2.ts";
import { readEffectiveQcReport } from "../../src/qc/authoritative-qc.ts";
import { readQcEvaluation } from "../../src/qc/enforce.ts";
import { answerIsSemanticPlaceholder } from "../../src/qc/observation-state.ts";
import { measureImage } from "../../src/qc/review.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";

const projectId = "AARAV_DEMO";
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/aarav-demo/project.json", "utf8")));
const store = new FileAssetStore("outputs");
const dir = store.projectDir(projectId);
const designId = "ast_b7ade2f3-1067-4cbe-90f0-2dec34b4c48a";

const supplementalPath = join(dir, "qc-vision-reference-gemini-3.1-pro-2026-12-15.json");
const supplemental = existsSync(supplementalPath)
  ? JSON.parse(readFileSync(supplementalPath, "utf8")) as { results: Array<Record<string, unknown>> }
  : { results: [] };

const views = store.listAssets(projectId).filter((a) => a.deliverableType === "character_reference_sheet" && a.lineage === "current");

const records = views.map((asset) => {
  const imagePath = join(dir, "assets", asset.assetId, "image.png");
  const bytes = existsSync(imagePath) ? readFileSync(imagePath) : Buffer.alloc(0);
  const measured = bytes.length ? measureImage(bytes, asset.mimeType) : null;
  const checklist = buildImageChecklist({
    deliverableType: "character_reference_sheet",
    project,
    entityCode: "AARAV",
    referenceView: asset.view,
    references: [{
      assetId: designId,
      sha256: store.getAsset(projectId, designId).sha256,
      role: "character_identity",
      approved: true,
      lineage: "current",
      deliverableType: "character_design",
    }],
  });
  const stored = readEffectiveQcReport(dir, asset.assetId);
  const evaluation = readQcEvaluation(dir, asset.assetId);
  const sup = supplemental.results.find((r) => r.assetId === asset.assetId);
  return {
    assetId: asset.assetId,
    view: asset.view,
    dimensions: measured ? { width: measured.width, height: measured.height, mimeType: asset.mimeType } : null,
    parentDesignId: designId,
    checklistVersion: checklist.map((c) => ({ item: c.item, checkable: c.checkable, mustPass: c.mustPass })),
    storedQc: stored ? {
      source: stored.source,
      verdict: stored.report.verdict,
      workflowState: stored.report.workflowState,
      semanticAvailable: evaluation?.semanticAvailable ?? false,
      placeholderAnswers: stored.report.answers.filter((a) => a.source === "visual" && answerIsSemanticPlaceholder(a.evidence)).map((a) => a.item),
      markSide: stored.report.answers.find((a) => a.item === "mark_side"),
    } : null,
    supplementalGemini31: sup ?? null,
  };
});

console.log(JSON.stringify({ auditedAt: new Date().toISOString(), projectId, records }, null, 2));