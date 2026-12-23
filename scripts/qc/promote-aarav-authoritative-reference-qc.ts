/**
 * Promotes policy-corrected supplemental vision QC for back (+ front when checklist allows pass).
 * Does not overwrite per-asset qc.json placeholders.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { promoteSupplementalVisionQc } from "../../src/qc/promote-supplemental.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/aarav-demo/project.json", "utf8")));
const store = new FileAssetStore("outputs");
const summaryPath = join(store.projectDir(project.projectId), "qc-vision-reference-gemini-3.1-pro-2026-12-15.json");
const rawDir = join(store.projectDir(project.projectId), "qc-vision-raw-reference-3.1-pro");
const promotedBy = process.env.PROMOTED_BY?.trim() || "policy-resolution-2026-12-15";
const targets = [
  { assetId: "ast_ff249c94-b27c-41d7-a69f-ce50e835fa84", reason: "Supplemental gemini-3.1-pro-preview pass; back view checklist validated." },
  { assetId: "ast_cfa448a7-5ebc-43b8-929e-6187ca3cf4ae", reason: "Supplemental vision pass after head-and-shoulders body_proportions marked not applicable; mark_side pass retained." },
];

const results: unknown[] = [];
for (const target of targets) {
  const out = promoteSupplementalVisionQc(store, {
    project,
    projectId: project.projectId,
    assetId: target.assetId,
    supplementalSummaryPath: summaryPath,
    rawResponsePath: join(rawDir, `${target.assetId}.json`),
    promotedBy,
    reason: target.reason,
  });
  results.push({ assetId: target.assetId, promotionId: out.promotion.promotionId, verdict: out.asset.qcStatus, workflowState: out.asset.workflowState });
}
console.log(JSON.stringify({ promoted: results }, null, 2));