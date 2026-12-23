#!/usr/bin/env npx tsx
/**
 * Dry re-evaluation: rebuild expression checklists and compare to stored qc.json (no provider calls).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildImageChecklist } from "../../src/qc/checklist-v2.ts";
import { classifyReportFailures } from "../../src/qc/failure-classification.ts";
import { projectFixtureSchema, type QcReport } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";

const projectId = process.env.EROS_PROJECT_ID ?? "THE_LAST_LETTER";
const outputRoot = process.env.EROS_OUTPUT_ROOT ?? "outputs";
const fixturePath = process.argv[2] ?? "fixtures/the-last-letter/project.json";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync(fixturePath, "utf8")));
const store = new FileAssetStore(join(outputRoot));
const outDir = join(store.projectDir(projectId), "expression-qc-reeval");
mkdirSync(outDir, { recursive: true });

const assets = store.listAssets(projectId).filter((a) => a.deliverableType === "expression_set" && a.lineage === "current");

const summary: Array<Record<string, unknown>> = [];

for (const asset of assets) {
  const qcPath = join(store.projectDir(projectId), "assets", asset.assetId, "qc.json");
  if (!existsSync(qcPath)) continue;
  const oldReport = JSON.parse(readFileSync(qcPath, "utf8")) as QcReport;
  const checklist = buildImageChecklist({
    deliverableType: "expression_set",
    project,
    entityCode: asset.entityCode,
    expressionId: asset.view,
    references: [],
  });
  const applicable = new Set(checklist.filter((row) => row.checkable).map((row) => row.item));
  const strippedAnswers = oldReport.answers.filter((row) => applicable.has(row.item));
  const removedAsIrrelevant = oldReport.answers.filter((row) => row.answer === "fail" && !applicable.has(row.item));
  const classified = classifyReportFailures({ ...oldReport, answers: strippedAnswers }, checklist);
  const record = {
    assetId: asset.assetId,
    expressionId: asset.view,
  characterCode: asset.entityCode,
    oldVerdict: oldReport.verdict,
    checklistItemCount: checklist.length,
    applicableCount: applicable.size,
    removedIrrelevantFailures: removedAsIrrelevant.map((row) => ({ item: row.item, evidence: row.evidence })),
    remainingFailures: classified.filter((row) => row.answer === "fail"),
    note: "Authoritative qc.json is unchanged; this file is a dry comparison only.",
  };
  writeFileSync(join(outDir, `${asset.assetId}.json`), JSON.stringify(record, null, 2));
  summary.push(record);
}

writeFileSync(join(outDir, "summary.json"), JSON.stringify({ projectId, assetCount: summary.length, rows: summary }, null, 2));
console.log(JSON.stringify({ outDir, compared: summary.length }, null, 2));