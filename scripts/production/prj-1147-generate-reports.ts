import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { projectReport, stepReport } from "../../src/cost/report.ts";
import { openCallBook } from "../../src/cost/ledger.ts";
import { ledgerPolicy } from "../../src/config.ts";
import { readEffectiveQcReport } from "../../src/qc/authoritative-qc.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { summarizeLookDevPackage } from "../../src/workflows/lookdev-package.ts";

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const ledger = openCallBook(config.outputRoot, "PRJ_1147_CALL", ledgerPolicy(config, "PRJ_1147_CALL"));
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/PRJ_1147_CALL/project.json", "utf8")));
const projectDir = store.projectDir(project.projectId);
const assets = store.listAssets(project.projectId).filter((a) => a.lineage === "current");
const costs = projectReport(ledger, project.projectId);
const stepCosts = stepReport(ledger, project.projectId);
const byType = (t: string) => assets.filter((a) => a.deliverableType === t || a.deliverableType.includes(t));
const pass = assets.filter((a) => a.qcStatus === "pass").length;
const fail = assets.filter((a) => a.qcStatus !== "pass").length;
const repaired = assets.filter((a) => a.parentAssetId && a.revision > 1);
const summaryPath = join(projectDir, "full-lookdev-summary.json");
const runSummary = existsSync(summaryPath) ? JSON.parse(readFileSync(summaryPath, "utf8")) : {};

mkdirSync("docs/reports", { recursive: true });

const withImages = assets.filter((a) => existsSync(join(projectDir, "assets", a.assetId, "image.png"))).length;
const base = {
  generatedAt: new Date().toISOString(),
  worldHandoff: project.worldHandoffBinding,
  galleryUrl: "http://127.0.0.1:4210/prj1147",
  plannedDeliverables: 88,
  currentLineageCurrentAssets: assets.length,
  assetsWithImagePng: withImages,
  qcPass: pass,
  qcFailOrPending: fail,
  repairedChildren: repaired.length,
  qcMode: runSummary.qcMode ?? "unknown",
  claudeBlockedReason: runSummary.claudeBlockedReason ?? null,
  runCompletedAt: runSummary.completedAt ?? null,
  lookDevPackageComplete: runSummary.lookDevSummary?.complete ?? false,
  costs,
};

writeFileSync("docs/reports/PRJ_1147_CALL_FULL_LOOKDEV_EXECUTION.md", `# PRJ_1147_CALL full lookdev execution\n\n${JSON.stringify(base, null, 2)}\n`);
writeFileSync("docs/reports/PRJ_1147_CALL_CHARACTER_DESIGN_RESULTS.md", `# Character designs\n\n${byType("character_design").map((a) => `${a.entityCode} ${a.assetId} ${a.qcStatus}`).join("\n")}\n`);
writeFileSync("docs/reports/PRJ_1147_CALL_REFERENCE_VIEW_RESULTS.md", `# Reference views\n\n${byType("character_reference_sheet").map((a) => `${a.entityCode}/${a.view} ${a.assetId} ${a.qcStatus}`).join("\n")}\n`);
writeFileSync("docs/reports/PRJ_1147_CALL_COSTUME_PROP_LOCATION_RESULTS.md", `# Costumes, props, locations\n\n## Costumes\n${byType("costume_reference").map((a) => `${a.entityCode} ${a.qcStatus}`).join("\n")}\n\n## Props\n${byType("prop").map((a) => `${a.entityCode} ${a.qcStatus}`).join("\n")}\n\n## Locations\n${byType("location").map((a) => `${a.entityCode} ${a.qcStatus}`).join("\n")}\n`);
writeFileSync("docs/reports/PRJ_1147_CALL_SCENE_KEY_RESULTS.md", `# Scene keys\n\n${byType("scene_key").map((a) => `${a.entityCode} ${a.assetId} ${a.qcStatus}`).join("\n")}\n`);
writeFileSync("docs/reports/PRJ_1147_CALL_REPAIR_AND_QC_RESULTS.md", `# Repair and QC\n\n${repaired.map((a) => `${a.assetId} parent=${a.parentAssetId} verdict=${readEffectiveQcReport(projectDir, a.assetId)?.report.verdict}`).join("\n")}\n`);
writeFileSync("docs/reports/PRJ_1147_CALL_COST_RECONCILIATION.md", `# Cost reconciliation\n\n## Project totals\n\n${JSON.stringify(costs, null, 2)}\n\n## By workflow step\n\n${JSON.stringify(stepCosts, null, 2)}\n`);
writeFileSync("docs/reports/PRJ_1147_CALL_G1_DELIVERY_STATUS.md", `# G1 delivery status\n\n${JSON.stringify(summarizeLookDevPackage(store, project), null, 2)}\n`);
console.log(JSON.stringify(base, null, 2));