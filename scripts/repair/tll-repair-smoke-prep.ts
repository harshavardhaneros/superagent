/**
 * Build repair-candidate inventory and smoke-test prompt (no generation).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../apps/production/src/config.ts";
import { buildTargetedRepairPrompt } from "../../apps/production/src/qc/repair-prompt.ts";
import { buildImageChecklist } from "../../apps/production/src/qc/checklist-v2.ts";
import { qcApprovedReferences } from "../../apps/production/src/qc/tll-canonical-design.ts";
import { projectFixtureSchema, qcReportSchema } from "../../apps/production/src/schemas.ts";
import { FileAssetStore } from "../../apps/production/src/storage/fs-store.ts";

const CAMPAIGN = "tll_repair_campaign_2026-12-18_audit";
const LIVE = "tll_full_25_opus_reqc_v2_2026-12-18_live";
const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const projectDir = store.projectDir(project.projectId);
const audit = JSON.parse(readFileSync(join(projectDir, "repair-campaigns", CAMPAIGN, "qc-verdict-audit.json"), "utf8")) as {
  auditRows: Array<{
    assetId: string;
    validatedClassification: string;
    opusVerdict: string;
    stage: string;
    deliverableType: string;
  }>;
};

const overlayPath = join(projectDir, "repair-campaigns", CAMPAIGN, "dashboard-audit-overlay.json");
const overlay = existsSync(overlayPath)
  ? JSON.parse(readFileSync(overlayPath, "utf8")) as { assets: Array<{ assetId: string; validatedClassification: string }> }
  : null;
const repairableIds = new Set(
  overlay
    ? overlay.assets.filter((a) => a.validatedClassification === "B_confirmed_repairable").map((a) => a.assetId)
    : audit.auditRows.filter((r) => r.validatedClassification === "confirmed_repairable_failure").map((r) => r.assetId),
);

const candidates = audit.auditRows
  .filter((r) => repairableIds.has(r.assetId))
  .map((r) => {
    const live = JSON.parse(readFileSync(join(projectDir, "claude-opus-reqc", LIVE, "live", `${r.assetId}.json`), "utf8"));
    const asset = store.getAsset(project.projectId, r.assetId);
    const checklist = buildImageChecklist({
      deliverableType: asset.deliverableType,
      project,
      entityCode: asset.entityCode,
      expressionId: asset.view,
      referenceView: asset.view,
      references: qcApprovedReferences(store, project.projectId, asset),
    });
    const report = qcReportSchema.parse({
      assetId: r.assetId,
      verdict: live.verdict,
      workflowState: live.workflowState ?? "clear",
      sawGenerationPrompt: false,
      checklistVersion: "character_design_v2_simple",
      answers: live.answers.map((a: { item: string; answer: string; evidence: string; confidence?: number }) => ({
        item: a.item,
        mustPass: true,
        answer: a.answer,
        evidence: a.evidence,
        source: "visual",
        confidence: a.confidence,
      })),
      reviewer: "qc-reviewer",
      createdAt: live.completedAt ?? new Date().toISOString(),
    });
    const { prompt, failedItemIds, preserveItems } = buildTargetedRepairPrompt({
      project,
      asset,
      report,
      checklist,
      references: qcApprovedReferences(store, project.projectId, asset),
    });
    return {
      assetId: r.assetId,
      parentSha256: asset.sha256,
      character: asset.entityCode,
      stage: r.stage,
      validatedClassification: r.validatedClassification,
      failedItems: failedItemIds,
      repairPrompt: prompt,
      preserveItems,
    };
  });

const smokeTarget = candidates.find((c) => c.assetId === "ast_0c19519e-2b15-4ce3-856c-702e3e5f3847") ?? candidates[0]!;
const outDir = join(projectDir, "repair-campaigns", CAMPAIGN);
writeFileSync(join(outDir, "repair-candidates.json"), JSON.stringify({ createdAt: new Date().toISOString(), candidates }, null, 2));
writeFileSync(
  join(outDir, "repair-smoke-prep.json"),
  JSON.stringify(
    {
      status: "prompt_ready_generation_not_executed",
      reason: "Audit confirms defect before generation; live image provider not invoked in this prep step.",
      smokeTargetAssetId: smokeTarget.assetId,
      ...smokeTarget,
    },
    null,
    2,
  ),
);
console.log(JSON.stringify({ candidates: candidates.length, smokeTarget: smokeTarget.assetId }, null, 2));