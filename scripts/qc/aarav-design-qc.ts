import { readFileSync, writeFileSync } from "node:fs";
import { loadConfig } from "../../src/config.ts";
import { buildImageChecklist } from "../../src/qc/checklist-v2.ts";
import { assessStoredImage } from "../../src/qc/enforce.ts";
import { buildReviewerPayload } from "../../src/qc/reviewer-host.ts";
import { characterCardSummary } from "../../src/look/character-card.ts";
import { executeVisionReview, prepareVisionRequest, QC_VISION_MODEL } from "../../src/qc/gemini-reviewer.ts";
import { buildIndependentPacket } from "../../src/qc/independent.ts";
import { technicalChecks } from "../../src/qc/technical-v2.ts";
import { measureImage } from "../../src/qc/review.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";

const spentBefore = 0.1288875;
const config = loadConfig();
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/aarav-demo/project.json", "utf8")));
const store = new FileAssetStore(config.outputRoot);
const assets = store.listAssets(project.projectId).filter((asset) => asset.deliverableType === "character_design");
let spent = spentBefore;
const results: unknown[] = [];
for (const asset of assets) {
  const bytes = store.readBytes(asset);
  const prompt = readFileSync(`${store.projectDir(project.projectId)}/assets/${asset.assetId}/prompt.txt`, "utf8");
  const measured = measureImage(bytes, asset.mimeType);
  const technical = technicalChecks({ measured, aspectRatio: "3:4", sceneMean: null });
  const checklist = buildImageChecklist({
    deliverableType: asset.deliverableType,
    project,
    entityCode: asset.entityCode,
    references: [],
  });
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
    references: [],
    checklist,
    technical,
    images: [{ label: "target design", mimeType: asset.mimeType }],
  });
  const payload = buildReviewerPayload({
    packet,
    images: [{ role: "target", label: "target design", assetId: asset.assetId, mimeType: asset.mimeType, bytes }],
    forbiddenText: prompt,
  });
  const character = project.characters.find((item) => item.code === asset.entityCode) ?? project.characters[0]!;
  const request = prepareVisionRequest(payload, prompt, { characterCard: characterCardSummary(character) });
  const review = await executeVisionReview({
    request,
    authorized: true,
    spentUsd: spent,
    apiKey: config.apiKey,
    apiBase: config.apiBase,
  });
  if (!review.called || !review.accepted) {
    results.push({ assetId: asset.assetId, stopped: true, review });
    break;
  }
  spent += review.costUsd ?? request.quote.usd;
  const assessed = assessStoredImage({
    asset,
    bytes,
    project,
    aspectRatio: "3:4",
    references: [],
    generationPrompt: prompt,
    semanticAnswers: review.answers,
    semanticRuntimeReady: true,
  });
  const saved = store.writeIndependentQc(project.projectId, asset.assetId, assessed.report, assessed.evaluation);
  results.push({
    assetId: saved.assetId,
    verdict: assessed.report.verdict,
    workflowState: assessed.report.workflowState,
    approval: saved.approval.state,
    model: review.model,
    costUsd: review.costUsd,
    usage: review.usage,
    finishReason: review.finishReason,
  });
}
writeFileSync(`${store.projectDir(project.projectId)}/qc-spend.json`, JSON.stringify({
  model: QC_VISION_MODEL,
  priorSpendUsd: spentBefore,
  spentAfterUsd: spent,
  invoiceConfirmedUsd: 0,
  results,
}, null, 2));
console.log(JSON.stringify({ model: QC_VISION_MODEL, spentAfterUsd: spent, results }, null, 2));
