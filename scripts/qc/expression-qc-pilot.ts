import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { buildImageChecklist } from "../../src/qc/checklist-v2.ts";
import { assessStoredImage } from "../../src/qc/enforce.ts";
import { executeVisionReview, PILOT_CAP_USD, PILOT_SAFETY_MARGIN, prepareVisionRequest, quoteVisionReview } from "../../src/qc/gemini-reviewer.ts";
import { buildIndependentPacket } from "../../src/qc/independent.ts";
import { faceHalves } from "../../src/qc/mark-view.ts";
import { measureImage } from "../../src/qc/review.ts";
import { buildReviewerPayload } from "../../src/qc/reviewer-host.ts";
import { technicalChecks } from "../../src/qc/technical-v2.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";

const ids = [
  "ast_d7b28f9a-bf52-4640-aa68-653f84e66ba5",
  "ast_23396880-3563-41c2-b7e6-8b4808f88eee",
  "ast_a0c87005-b086-4b34-a4ed-a724eee98587",
];

const sendAuthorized = process.env.QC_PILOT_CONFIRM === "send";
const config = loadConfig();
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/first-light-demo/project.json", "utf8")));
const store = new FileAssetStore(config.outputRoot);
const ceiling = quoteVisionReview({ imageCount: 8, textTokens: 8000 });
const FIRST_CALL_RESERVED_USD = 0.04848;
const MEASURED_NEUTRAL_USD = 0.020085;
const worst = FIRST_CALL_RESERVED_USD + MEASURED_NEUTRAL_USD + ceiling.usd * ids.length * PILOT_SAFETY_MARGIN;
if (worst > PILOT_CAP_USD) {
  console.log(JSON.stringify({ stopped: true, reason: "worst-case estimate exceeds $2", worstUsd: worst }));
  process.exit(2);
}
if (!config.apiKey) {
  console.log(JSON.stringify({ stopped: true, reason: "no API key configured" }));
  process.exit(2);
}

const expectedNeutralPacket = "2a9b74b4c477f2a06a6088f6719211126d68eb422b2761ab8d5250f85030052e";
const results: unknown[] = [];
let spent = sendAuthorized ? FIRST_CALL_RESERVED_USD + MEASURED_NEUTRAL_USD : 0;
for (const id of ids) {
  const asset = store.getAsset(project.projectId, id);
  const bytes = store.readBytes(asset);
  const references = asset.referenceAssetIds.map((assetId) => {
    const reference = store.getAsset(project.projectId, assetId);
    return {
      assetId,
      sha256: reference.sha256,
      role: "character_identity",
      approved: reference.approval.state === "approved",
      lineage: reference.lineage,
      deliverableType: reference.deliverableType,
      view: reference.view,
    };
  });
  const checklist = buildImageChecklist({
    deliverableType: asset.deliverableType,
    project,
    entityCode: asset.entityCode,
    shotCode: "SC001_SH010",
    expressionId: asset.view,
    references,
  });
  const measured = measureImage(bytes, asset.mimeType);
  const technical = technicalChecks({ measured, aspectRatio: "3:4", sceneMean: null });
  let crops: Array<{ label: string; bytes: Buffer }> = [];
  try {
    const halves = faceHalves(bytes);
    crops = [
      { label: "SCREEN-LEFT", bytes: halves.left },
      { label: "SCREEN-RIGHT", bytes: halves.right },
    ];
  } catch {
    crops = [];
  }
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
    images: [{ label: `generated-${asset.deliverableType}`, mimeType: asset.mimeType }, ...crops.map((crop) => ({ label: crop.label, mimeType: "image/png" }))],
  });
  const promptPath = join(store.projectDir(project.projectId), "assets", asset.assetId, "prompt.txt");
  const forbidden = readFileSync(promptPath, "utf8");
  const payload = buildReviewerPayload({
    packet,
    forbiddenText: forbidden,
    images: [
      { role: "target", label: asset.view ?? "expression", assetId: asset.assetId, mimeType: asset.mimeType, bytes },
      ...references.filter((reference) => reference.approved && reference.lineage === "current").map((reference) => {
        const stored = store.getAsset(project.projectId, reference.assetId);
        return { role: "reference" as const, label: stored.view ?? stored.deliverableType, assetId: stored.assetId, mimeType: stored.mimeType, bytes: store.readBytes(stored) };
      }),
      ...crops.map((crop) => ({ role: "reference" as const, label: crop.label, assetId: asset.assetId, mimeType: "image/png", bytes: crop.bytes })),
    ],
  });
  if (id === ids[0] && packet.packetId !== expectedNeutralPacket) {
    results.push({ assetId: id, stopped: true, reason: `Packet is ${packet.packetId}, not the prepared neutral packet.` });
    break;
  }
  const request = prepareVisionRequest(payload, forbidden);
  const reserve = request.quote.usd * PILOT_SAFETY_MARGIN;
  if (spent + reserve > PILOT_CAP_USD) {
    results.push({ assetId: id, stopped: true, reason: "next quote could exceed the $2 cap", spent });
    break;
  }
  if (!sendAuthorized) {
    const prepared = {
      sendAuthorized: false,
      model: request.model,
      endpoint: `${config.apiBase}/${config.apiVersion}/models/${request.model}:generateContent`,
      assetId: asset.assetId,
      view: asset.view,
      packetId: packet.packetId,
      revision: asset.revision,
      quoteUsd: request.quote.usd,
      imageCount: request.quote.imageCount,
      images: payload.images.map((image) => ({ role: image.role, label: image.label, assetId: image.assetId, byteLength: image.bytes.length })),
      generationPromptIncluded: false,
    };
    results.push(prepared);
    break;
  }
  const rawPath = join(store.projectDir(project.projectId), "qc-vision-raw", `${asset.assetId}.json`);
  mkdirSync(join(store.projectDir(project.projectId), "qc-vision-raw"), { recursive: true });
  const review = await executeVisionReview({
    request,
    authorized: true,
    spentUsd: spent,
    apiKey: config.apiKey,
    apiBase: config.apiBase,
    timeoutMs: 90_000,
    onRawBody: (bodyText) => writeFileSync(rawPath, bodyText),
  });
  if (!review.called || !review.accepted) {
    results.push({ assetId: id, called: review.called, accepted: review.called ? review.accepted : false, reason: review.called ? review.reason : review.reason, usage: review.called ? review.usage : undefined, costUsd: review.called ? review.costUsd : undefined, rawText: review.called ? review.rawText : undefined });
    break;
  }
  const actual = review.costUsd ?? request.quote.usd;
  spent += actual;
  const needed = checklist.filter((item) => item.checkable && item.kind !== "technical").map((item) => item.item);
  const semantic = review.answers.filter((answer) => needed.includes(answer.item));
  const missing = needed.filter((item) => semantic.filter((answer) => answer.item === item).length !== 1);
  if (missing.length || semantic.some((answer) => answer.evidence.trim().length < 8)) {
    results.push({ assetId: id, view: asset.view, packetId: packet.packetId, called: true, persisted: false, model: review.model, usage: review.usage, costUsd: review.costUsd, error: `The reviewer did not answer every semantic item once: ${missing.join(", ") || "evidence too short"}.`, rawAnswers: review.answers });
    break;
  }
  try {
    const assessed = assessStoredImage({
      asset,
      bytes,
      project,
      aspectRatio: "3:4",
      shotCode: "SC001_SH010",
      expressionId: asset.view,
      references,
      generationPrompt: forbidden,
      semanticAnswers: semantic.map((answer) => ({
        item: answer.item,
        answer: answer.answer,
        evidence: answer.evidence.slice(0, 300),
        confidence: answer.confidence ?? 0,
      })),
      semanticRuntimeReady: true,
    });
    const saved = store.writeIndependentQc(project.projectId, asset.assetId, assessed.report, assessed.evaluation);
    results.push({
      assetId: id,
      view: asset.view,
      packetId: assessed.packet.packetId,
      revision: asset.revision,
      verdict: assessed.report.verdict,
      approval: saved.approval.state,
      answers: assessed.report.answers.map((answer) => ({ item: answer.item, answer: answer.answer, evidence: answer.evidence })),
      usage: review.usage,
      costUsd: review.costUsd,
      model: review.model,
    });
  } catch (error) {
    results.push({
      assetId: id,
      view: asset.view,
      packetId: packet.packetId,
      called: true,
      persisted: false,
      model: review.model,
      usage: review.usage,
      costUsd: review.costUsd,
      error: error instanceof Error ? error.message : "validation failed",
      rawAnswers: review.answers,
    });
    break;
  }
}

const outDir = store.projectDir(project.projectId);
mkdirSync(outDir, { recursive: true });
const file = sendAuthorized ? "qc-vision-pilot.json" : "qc-neutral-request-prepared.json";
writeFileSync(join(outDir, file), JSON.stringify({ model: "gemini-3.5-flash", sendAuthorized, spentUsd: spent, worstCaseUsd: worst, results }, null, 2));
console.log(JSON.stringify({ spentUsd: spent, worstCaseUsd: worst, results }, null, 2));
