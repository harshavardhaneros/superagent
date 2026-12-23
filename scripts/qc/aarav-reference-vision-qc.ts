/**
 * Re-runs independent vision QC on Aarav reference views only.
 * Does not overwrite per-asset qc.json files (historical placeholder records stay as-is).
 * Requires --confirm-paid-vision and PILOT_CAP headroom.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { buildImageChecklist } from "../../src/qc/checklist-v2.ts";
import { assessStoredImage } from "../../src/qc/enforce.ts";
import { expandReviewerImages } from "../../src/qc/face-crops.ts";
import { executeVisionReview, prepareVisionRequest, quoteVisionReview, PILOT_CAP_USD } from "../../src/qc/gemini-reviewer.ts";
import { buildIndependentPacket } from "../../src/qc/independent.ts";
import { buildReviewerPayload } from "../../src/qc/reviewer-host.ts";
import { characterCardSummary } from "../../src/look/character-card.ts";
import { technicalChecks } from "../../src/qc/technical-v2.ts";
import { measureImage } from "../../src/qc/review.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";

const confirm = process.argv.includes("--confirm-paid-vision");
const config = loadConfig();
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/aarav-demo/project.json", "utf8")));
const store = new FileAssetStore(config.outputRoot);
const character = project.characters[0]!;
const views = store.listAssets(project.projectId).filter((a) => a.deliverableType === "character_reference_sheet" && a.lineage === "current");
const spendPath = join(store.projectDir(project.projectId), "qc-spend.json");
const prior = existsSync(spendPath) ? JSON.parse(readFileSync(spendPath, "utf8")) as { spentAfterUsd?: number } : { spentAfterUsd: 0 };
let spent = prior.spentAfterUsd ?? 0;
const model = config.visionModel;
const ceilingOne = quoteVisionReview({ imageCount: 5, textTokens: 4000, model }).usd;
const ceilingAll = ceilingOne * views.length;
if (!confirm) {
  console.log(JSON.stringify({ stopped: true, reason: "Pass --confirm-paid-vision to authorize paid vision QC.", model, views: views.length, ceilingUsd: ceilingAll, spentUsd: spent, capUsd: PILOT_CAP_USD }, null, 2));
  process.exit(0);
}
if (!config.apiKey) throw new Error("No API key configured.");
if (spent + ceilingAll > PILOT_CAP_USD) throw new Error(`Four-view ceiling $${ceilingAll.toFixed(4)} plus prior $${spent.toFixed(4)} exceeds $${PILOT_CAP_USD} pilot cap.`);

const rawDir = join(store.projectDir(project.projectId), "qc-vision-raw-reference-3.1-pro");
mkdirSync(rawDir, { recursive: true });
const results: unknown[] = [];

const order = ["front", "three_quarter", "profile", "back"];
for (const asset of views.sort((a, b) => order.indexOf(a.view ?? "") - order.indexOf(b.view ?? ""))) {
  const bytes = store.readBytes(asset);
  const forbiddenText = readFileSync(join(store.projectDir(project.projectId), "assets", asset.assetId, "prompt.txt"), "utf8");
  const parent = store.getAsset(project.projectId, asset.parentAssetId ?? asset.referenceAssetIds[0]!);
  const parentBytes = store.readBytes(parent);
  const references = [{
    assetId: parent.assetId,
    sha256: parent.sha256,
    role: "character_identity" as const,
    approved: parent.approval.state === "approved",
    lineage: parent.lineage,
    deliverableType: parent.deliverableType,
    view: parent.view,
  }];
  const checklist = buildImageChecklist({
    deliverableType: asset.deliverableType,
    project,
    entityCode: asset.entityCode,
    referenceView: asset.view,
    references,
  });
  const measured = measureImage(bytes, asset.mimeType);
  const technical = technicalChecks({ measured, aspectRatio: "3:4", sceneMean: null });
  const packet = buildIndependentPacket({
    asset: {
      assetId: asset.assetId,
      deliverableType: asset.deliverableType,
      width: asset.width,
      height: asset.height,
      mimeType: asset.mimeType,
      sha256: asset.sha256,
      inputsHash: asset.inputsHash,
      lineage: asset.lineage,
      revision: asset.revision,
    },
    references,
    checklist,
    technical,
    images: [{ label: `generated-${asset.deliverableType}`, mimeType: asset.mimeType }],
  });
  const payload = buildReviewerPayload({
    packet,
    forbiddenText,
    images: expandReviewerImages([
      { role: "target", label: asset.view ?? "view", assetId: asset.assetId, mimeType: asset.mimeType, bytes },
      { role: "reference", label: "identity", assetId: parent.assetId, mimeType: parent.mimeType, bytes: parentBytes },
    ]),
  });
  const request = prepareVisionRequest(payload, forbiddenText, {
    characterCard: characterCardSummary(character),
    referenceView: asset.view,
    model,
  });
  const review = await executeVisionReview({
    request,
    authorized: true,
    spentUsd: spent,
    apiKey: config.apiKey,
    apiBase: config.apiBase,
    onRawBody: (body) => writeFileSync(join(rawDir, `${asset.assetId}.json`), body),
  });
  if (!review.called || !review.accepted || !("answers" in review)) {
    results.push({ assetId: asset.assetId, view: asset.view, stopped: true, review });
    break;
  }
  spent += review.costUsd ?? request.quote.usd;
  let assessed: ReturnType<typeof assessStoredImage>;
  try {
    assessed = assessStoredImage({
      asset,
      bytes,
      project,
      aspectRatio: "3:4",
      references,
      referenceView: asset.view,
      generationPrompt: forbiddenText,
      semanticAnswers: review.answers,
      semanticRuntimeReady: true,
    });
  } catch (error) {
    results.push({
      assetId: asset.assetId,
      view: asset.view,
      requestedModel: model,
      modelVersion: review.modelVersion ?? null,
      latencyMs: review.latencyMs,
      usage: review.usage,
      costUsd: review.costUsd,
      validationError: error instanceof Error ? error.message : String(error),
      historicalQcJsonUnchanged: true,
    });
    continue;
  }
  results.push({
    assetId: asset.assetId,
    view: asset.view,
    requestedModel: model,
    modelVersion: review.modelVersion ?? null,
    latencyMs: review.latencyMs,
    verdict: assessed.report.verdict,
    workflowState: assessed.report.workflowState,
    mark_side: assessed.report.answers.find((a) => a.item === "mark_side"),
    usage: review.usage,
    costUsd: review.costUsd,
    finishReason: review.finishReason,
    packetId: assessed.packet.packetId,
    historicalQcJsonUnchanged: true,
  });
}

const outPath = join(store.projectDir(project.projectId), "qc-vision-reference-gemini-3.1-pro-2026-12-15.json");
writeFileSync(outPath, JSON.stringify({
  model,
  authorized: true,
  priorSpendUsd: prior.spentAfterUsd ?? 0,
  addedSpendUsd: spent - (prior.spentAfterUsd ?? 0),
  spentAfterUsd: spent,
  results,
  note: "Supplemental vision QC only. assets/*/qc.json and design qc-spend rows were not rewritten.",
}, null, 2));
console.log(JSON.stringify({ model, outPath, spentAfterUsd: spent, results }, null, 2));