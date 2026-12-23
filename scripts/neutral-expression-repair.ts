import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../src/config.ts";
import { openCallBook } from "../src/cost/ledger.ts";
import { executePaidCall } from "../src/cost/gate.ts";
import { loadPricingCatalog } from "../src/qc/repair-brief.ts";
import { assessStoredImage } from "../src/qc/enforce.ts";
import { executeVisionReview, PILOT_CAP_USD, PILOT_SAFETY_MARGIN, prepareVisionRequest, quoteVisionReview } from "../src/qc/gemini-reviewer.ts";
import { buildIndependentPacket } from "../src/qc/independent.ts";
import { buildImageChecklist } from "../src/qc/checklist-v2.ts";
import { faceHalves } from "../src/qc/mark-view.ts";
import { measureImage } from "../src/qc/review.ts";
import { buildReviewerPayload } from "../src/qc/reviewer-host.ts";
import { technicalChecks } from "../src/qc/technical-v2.ts";
import { NanoBananaClient } from "../src/providers/nano-banana.ts";
import { inputsHash } from "../src/prompts/recipes.ts";
import { projectFixtureSchema } from "../src/schemas.ts";
import { FileAssetStore } from "../src/storage/fs-store.ts";
import { readPngSize } from "../src/image/png.ts";

const NEUTRAL = "ast_d7b28f9a-bf52-4640-aa68-653f84e66ba5";
const NOTICING = "ast_23396880-3563-41c2-b7e6-8b4808f88eee";
const LOOKING = "ast_a0c87005-b086-4b34-a4ed-a724eee98587";
const EXPECTED_PROMPT = "d34d78a146ffead9e2661dbf3f3e1797c07e113b6ad9e2ab6bd478b813bc5a6d";
const send = process.env.REPAIR_CONFIRM === "send";

const config = loadConfig();
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/first-light-demo/project.json", "utf8")));
const store = new FileAssetStore(config.outputRoot);
const catalog = loadPricingCatalog();
const book = openCallBook(config.outputRoot, project.projectId, {
  totalUsd: config.projectBudgetUsd,
  maxCalls: config.maxCalls,
  maxPerCallUsd: config.maxPerCallUsd,
});

function fileHash(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

const originals = [NEUTRAL, NOTICING, LOOKING].map((id) => {
  const meta = JSON.parse(readFileSync(`outputs/FIRST_LIGHT_DEMO/assets/${id}/metadata.json`, "utf8")) as { sha256: string; qcStatus: string; approval: { state: string }; view: string };
  const image = fileHash(`outputs/FIRST_LIGHT_DEMO/assets/${id}/image.png`);
  const qc = fileHash(`outputs/FIRST_LIGHT_DEMO/assets/${id}/qc.json`);
  return { id, view: meta.view, qcStatus: meta.qcStatus, approval: meta.approval.state, image, qc, metadataSha: meta.sha256, intact: image === meta.sha256 };
});
const prompt = readFileSync(`outputs/FIRST_LIGHT_DEMO/assets/${NEUTRAL}/prompt.txt`);
const promptHash = createHash("sha256").update(prompt).digest("hex");
const ledgerStat = statSync("outputs/FIRST_LIGHT_DEMO/provider_calls.json");
const priorRepair = book.list().filter((call) => call.workflowStep === "expression_repair");
const preflight = {
  send,
  allowPaid: config.allowPaid,
  model: config.model,
  paidAttempts: book.paidAttempts(),
  maxCalls: book.budget.maxCalls,
  remainingSlots: book.budget.maxCalls - book.paidAttempts(),
  promptHashMatches: promptHash === EXPECTED_PROMPT,
  priorRepairCalls: priorRepair.length,
  originalsIntact: originals.every((item) => item.intact),
  ledgerMtime: ledgerStat.mtime.toISOString(),
  ledgerBytes: ledgerStat.size,
};
if (!preflight.allowPaid || !preflight.promptHashMatches || !preflight.originalsIntact || preflight.priorRepairCalls > 0 || preflight.remainingSlots < 1 || config.model !== "gemini-nano-banana-3") {
  console.log(JSON.stringify({ stopped: true, reason: "preflight failed", preflight, originals }, null, 2));
  process.exit(2);
}
if (!send) {
  console.log(JSON.stringify({ stopped: true, reason: "REPAIR_CONFIRM is not send. Nothing was reserved.", preflight, originals }, null, 2));
  process.exit(0);
}

const recovered = await book.quarantineUnresolved();
if (recovered.length) {
  console.log(JSON.stringify({ stopped: true, reason: "An unfinished provider call was quarantined and was not submitted again.", recovered: recovered.map((call) => call.id) }, null, 2));
  process.exit(2);
}

const neutral = store.getAsset(project.projectId, NEUTRAL);
const references = neutral.referenceAssetIds.map((assetId, index) => {
  const reference = store.getAsset(project.projectId, assetId);
  return {
    assetId,
    role: "character_identity" as const,
    purpose: `the approved ${reference.view} view on Mira's character sheet. Match this person. Change only the expression.`,
    mimeType: reference.mimeType,
    bytes: store.readBytes(reference),
    index: index + 1,
  };
});
const provider = new NanoBananaClient({
  modelId: config.model,
  apiKey: config.apiKey ?? "",
  apiBase: config.apiBase,
  apiVersion: config.apiVersion,
  timeoutMs: config.timeoutMs,
  allowPaid: true,
  confirmPaid: true,
  estimateUsd: config.estimateUsd,
  imageSize: config.imageSize,
});
let paid;
try {
  paid = await executePaidCall({
    book,
    provider,
    catalog,
    request: {
      prompt: prompt.toString("utf8"),
      aspectRatio: "3:4",
      imageSize: "1K",
      mimeType: "image/png",
      references,
    },
    context: {
      projectId: project.projectId,
      workflowName: "expression_repair",
      workflowStep: "expression_repair",
      targetKind: "expression",
      targetId: NEUTRAL,
      attemptNo: 12,
      characterId: "MIRA",
      promptText: prompt.toString("utf8"),
    },
  });
} catch (error) {
  console.log(JSON.stringify({ stopped: true, reason: error instanceof Error ? error.message : "generation failed", retried: false }, null, 2));
  process.exit(2);
}

const size = readPngSize(paid.response.bytes);
if (!size) {
  console.log(JSON.stringify({ stopped: true, reason: "The provider response had no readable PNG. It was not sent again.", callId: paid.callId }, null, 2));
  process.exit(2);
}
const saved = store.saveAsset({
  projectId: project.projectId,
  deliverableType: "expression_set",
  entityCode: "MIRA",
  promptVersion: neutral.promptVersion,
  recipeId: "expression_set",
  modelId: paid.response.modelId,
  referenceAssetIds: neutral.referenceAssetIds,
  width: size.width,
  height: size.height,
  mimeType: "image/png",
  bytes: paid.response.bytes,
  inputsHash: inputsHash({ repairOf: NEUTRAL, attempt: 12, promptHash }),
  qcStatus: "needs_person",
  revision: neutral.revision + 1,
  promptText: prompt.toString("utf8"),
  parentAssetId: NEUTRAL,
  providerCallId: paid.callId,
  view: "neutral",
}, {
  assetId: "pending",
  verdict: "needs_person",
  answers: [],
  reviewer: "image-qc-reviewer",
  sawGenerationPrompt: false,
  createdAt: new Date().toISOString(),
}, "expression_repair");

const after = [NEUTRAL, NOTICING, LOOKING].map((id) => fileHash(`outputs/FIRST_LIGHT_DEMO/assets/${id}/image.png`));
if (after.some((hash, index) => hash !== originals[index]!.image)) {
  console.log(JSON.stringify({ stopped: true, reason: "An original expression file changed after the repair save.", saved: saved.assetId }, null, 2));
  process.exit(2);
}

const measured = measureImage(paid.response.bytes, "image/png");
const technical = technicalChecks({ measured, aspectRatio: "3:4", sceneMean: null });
const referenceFacts = references.map((reference) => {
  const stored = store.getAsset(project.projectId, reference.assetId);
  return {
    assetId: stored.assetId,
    sha256: stored.sha256,
    role: "character_identity",
    approved: stored.approval.state === "approved",
    lineage: stored.lineage,
    deliverableType: stored.deliverableType,
    view: stored.view,
  };
});
const checklist = buildImageChecklist({
  deliverableType: saved.deliverableType,
  project,
  entityCode: saved.entityCode,
  shotCode: "SC001_SH010",
  expressionId: "neutral",
  references: referenceFacts,
});
let crops: Array<{ label: string; bytes: Buffer }> = [];
try {
  const halves = faceHalves(paid.response.bytes);
  crops = [{ label: "SCREEN-LEFT", bytes: halves.left }, { label: "SCREEN-RIGHT", bytes: halves.right }];
} catch {
  crops = [];
}
const packet = buildIndependentPacket({
  asset: {
    assetId: saved.assetId,
    deliverableType: saved.deliverableType,
    width: saved.width,
    height: saved.height,
    mimeType: saved.mimeType,
    sha256: saved.sha256,
    inputsHash: saved.inputsHash,
    lineage: saved.lineage,
    revision: saved.revision,
  },
  references: referenceFacts,
  checklist,
  technical,
  images: [{ label: "generated-expression_set", mimeType: "image/png" }, ...crops.map((crop) => ({ label: crop.label, mimeType: "image/png" }))],
});
const payload = buildReviewerPayload({
  packet,
  forbiddenText: prompt.toString("utf8"),
  images: [
    { role: "target", label: "neutral", assetId: saved.assetId, mimeType: "image/png", bytes: paid.response.bytes },
    ...referenceFacts.filter((reference) => reference.approved && reference.lineage === "current").map((reference) => {
      const stored = store.getAsset(project.projectId, reference.assetId);
      return { role: "reference" as const, label: stored.view ?? stored.deliverableType, assetId: stored.assetId, mimeType: stored.mimeType, bytes: store.readBytes(stored) };
    }),
    ...crops.map((crop) => ({ role: "reference" as const, label: crop.label, assetId: saved.assetId, mimeType: "image/png", bytes: crop.bytes })),
  ],
});
const request = prepareVisionRequest(payload, prompt.toString("utf8"));
const spentUsd = 0.1288875;
const reserve = request.quote.usd * PILOT_SAFETY_MARGIN;
const qcAllowed = spentUsd + reserve <= PILOT_CAP_USD;
let qc: Record<string, unknown> = { called: false, reason: qcAllowed ? "not started" : "The QC quote would exceed the $2 cap." };
if (qcAllowed) {
  const rawPath = join(store.projectDir(project.projectId), "qc-vision-raw", `${saved.assetId}.json`);
  mkdirSync(join(store.projectDir(project.projectId), "qc-vision-raw"), { recursive: true });
  const review = await executeVisionReview({
    request,
    authorized: true,
    spentUsd,
    apiKey: config.apiKey,
    apiBase: config.apiBase,
    timeoutMs: 90_000,
    onRawBody: (bodyText) => writeFileSync(rawPath, bodyText),
  });
  if (!review.called || !review.accepted) {
    qc = { called: review.called, accepted: false, reason: review.reason, retried: false };
  } else {
    const needed = checklist.filter((item) => item.checkable && item.kind !== "technical").map((item) => item.item);
    const semantic = review.answers.filter((answer) => needed.includes(answer.item));
    const missing = needed.filter((item) => semantic.filter((answer) => answer.item === item).length !== 1);
    if (missing.length) {
      qc = { called: true, accepted: true, persisted: false, reason: `Missing checklist answers: ${missing.join(", ")}`, costUsd: review.costUsd, retried: false };
    } else {
      try {
        const assessed = assessStoredImage({
          asset: saved,
          bytes: paid.response.bytes,
          project,
          aspectRatio: "3:4",
          shotCode: "SC001_SH010",
          expressionId: "neutral",
          references: referenceFacts,
          generationPrompt: prompt.toString("utf8"),
          semanticAnswers: semantic.map((answer) => ({
            item: answer.item,
            answer: answer.answer,
            evidence: answer.evidence.slice(0, 300),
            confidence: answer.confidence ?? 0,
          })),
          semanticRuntimeReady: true,
        });
        const recorded = store.writeIndependentQc(project.projectId, saved.assetId, assessed.report, assessed.evaluation);
        qc = {
          called: true,
          accepted: true,
          persisted: true,
          packetId: assessed.packet.packetId,
          verdict: assessed.report.verdict,
          approval: recorded.approval.state,
          costUsd: review.costUsd,
          usage: review.usage,
          answers: assessed.report.answers.map((answer) => ({ item: answer.item, answer: answer.answer, evidence: answer.evidence })),
        };
      } catch (error) {
        qc = { called: true, accepted: true, persisted: false, reason: error instanceof Error ? error.message : "validation failed", costUsd: review.costUsd, retried: false };
      }
    }
  }
}

const planPath = "outputs/FIRST_LIGHT_DEMO/expression-repair-plan.json";
const plan = JSON.parse(readFileSync(planPath, "utf8")) as { submitted: boolean; jobs: Array<Record<string, unknown>> };
const job = plan.jobs.find((item) => item.assetId === NEUTRAL);
if (job) {
  job.submitted = true;
  job.resultAssetId = saved.assetId;
  job.resultSha256 = saved.sha256;
}
writeFileSync(planPath, JSON.stringify(plan, null, 2));
const summary = {
  preflight,
  callId: paid.callId,
  assetId: saved.assetId,
  sha256: saved.sha256,
  parentAssetId: NEUTRAL,
  width: size.width,
  height: size.height,
  technical: technical.map((item) => ({ item: item.item, result: item.result })),
  qc,
  approval: "pending",
  justNoticedSubmitted: false,
  lookingDownRegenerated: false,
  originals,
};
writeFileSync("outputs/FIRST_LIGHT_DEMO/neutral-repair-result.json", JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
