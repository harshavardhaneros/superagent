/**
 * Paid-run preflight for The Last Letter Stage 2. No provider calls, no reservations.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ledgerPolicy, loadConfig } from "../../src/config.ts";
import { openCallBook, type ProviderCall } from "../../src/cost/ledger.ts";
import { loadPricingCatalog, quoteImageCall } from "../../src/cost/pricing.ts";
import { quoteVisionReview } from "../../src/qc/gemini-reviewer.ts";
import { assertWorldBibleValid } from "../../src/look/world-bible.ts";
import { buildImageChecklist } from "../../src/qc/checklist-v2.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { formatUsd, parseUsd } from "../../src/money.ts";
import { addUsd } from "../../src/money.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
assertWorldBibleValid(project);

const config = loadConfig();
const catalog = loadPricingCatalog();
const policy = ledgerPolicy(config, project.projectId);
const outDir = join(config.outputRoot, project.projectId);
const ledgerPath = join(outDir, "provider_calls.json");

const imageQuote = quoteImageCall({ catalog, modelId: config.model, imageSize: config.imageSize, referenceImageCount: 0 });
const refQuote = quoteImageCall({ catalog, modelId: config.model, imageSize: config.imageSize, referenceImageCount: 1 });
const visionQuote = quoteVisionReview({ imageCount: 4, textTokens: 2500, model: config.visionModel });

const designImages = 6;
const designQc = 6;
const referenceImages = 8;
const referenceQc = 8;
const repairAllowance = 2;

const expectedOps = {
  nanoBanana: { character_design: designImages, character_reference_sheet: referenceImages, image_repair: repairAllowance },
  geminiVision: { vision_qc: designQc + referenceQc },
};

function estimateImageCost(count: number, quote: typeof imageQuote): bigint {
  if (!quote.estimatedUsd) return 0n;
  return parseUsd(quote.estimatedUsd) * BigInt(count);
}

const lowImage = estimateImageCost(designImages, imageQuote) + estimateImageCost(referenceImages, refQuote);
const highImage = addUsd([lowImage, estimateImageCost(repairAllowance, imageQuote)]);
const visionLow = parseUsd(visionQuote.usd.toFixed(8)) * BigInt(designQc + referenceQc);
const visionHigh = (visionLow * 12n) / 10n;

let ledgerSnapshot: { path: string; exists: boolean; callCount: number; openCalls: number } = {
  path: ledgerPath,
  exists: existsSync(ledgerPath),
  callCount: 0,
  openCalls: 0,
};
if (ledgerSnapshot.exists) {
  const book = openCallBook(config.outputRoot, project.projectId, policy);
  const calls = book.list();
  ledgerSnapshot.callCount = calls.length;
  ledgerSnapshot.openCalls = calls.filter((c) => ["reserved", "submitting", "submitted", "needs_reconcile", "needs_person"].includes(c.state)).length;
}

const checklist = buildImageChecklist({
  deliverableType: "character_design",
  project,
  entityCode: "CHAR_KAVYA",
  references: [],
});

const checks = {
  fixture: { ok: true, path: "fixtures/the-last-letter/project.json", projectId: project.projectId },
  outputDir: { ok: true, path: outDir, writable: existsSync(config.outputRoot) },
  nanoBanana: {
    model: config.model,
    apiBase: config.apiBase,
    apiKeyConfigured: Boolean(config.apiKey),
    allowPaid: config.allowPaid,
    imageSize: config.imageSize,
    pricingVerified: imageQuote.verified,
    reserveUsdPerDesign: imageQuote.reserveUsd,
  },
  geminiVision: {
    model: config.visionModel,
    mode: config.visionQcMode,
    apiKeyConfigured: Boolean(config.apiKey),
    quoteUsdPerReviewCeiling: visionQuote.usd,
  },
  developmentPolicy: {
    developmentMode: config.developmentMode,
    devMaxCalls: config.devMaxCalls,
    devBudgetUsd: config.devBudgetUsd,
    ledgerPolicy: policy,
  },
  ledger: {
    ...ledgerSnapshot,
    reservationEnforcement: "executePaidCall / executeVisionPaidCall reserve before network (not exercised in preflight)",
  },
  qc: {
    designChecklistItems: checklist.length,
    referenceImageInputsRequiredForRefs: true,
  },
  expectedOperations: expectedOps,
  costEstimateUsd: {
    assumptions: [
      "Image estimates use verified rate-card reserves from data/pricing/gemini-image.json (1K, no input refs for designs; 1 parent ref for reference sheets).",
      "Vision estimates use quoteVisionReview ceiling (~4 images + text per asset); actual token usage may differ.",
      `Repair allowance: up to ${repairAllowance} extra Nano Banana calls (not required).`,
      "Preflight does not call providers or reserve budget.",
    ],
    nanoBananaLow: formatUsd(lowImage),
    nanoBananaHigh: formatUsd(highImage),
    geminiVisionLow: formatUsd(visionLow),
    geminiVisionHigh: formatUsd(visionHigh),
    combinedLow: formatUsd(lowImage + visionLow),
    combinedHigh: formatUsd(highImage + visionHigh),
  },
  paidRunCommand: [
    "NANO_BANANA_ALLOW_PAID=true EROS_DEVELOPMENT_MODE=true \\",
    "  npm run eros -- --fixture fixtures/the-last-letter/project.json character --character CHAR_KAVYA --candidates 3",
    "# Stage 2 batch script (both characters):",
    "  node --experimental-strip-types scripts/the-last-letter-design-phase.ts --confirm-paid",
    "# Studio review (live approvals; no spend until approvals trigger generation):",
    "  NANO_BANANA_ALLOW_PAID=true npm run eros -- review --fixture fixtures/the-last-letter/project.json --confirm-paid --port 4173",
  ],
};

const blockers: string[] = [];
if (!checks.nanoBanana.apiKeyConfigured) blockers.push("NANO_BANANA_API_KEY or GEMINI_API_KEY not set.");
if (!checks.nanoBanana.allowPaid) blockers.push("NANO_BANANA_ALLOW_PAID is not true.");
if (!checks.nanoBanana.pricingVerified) blockers.push("Nano Banana pricing catalog not verified.");
if (!imageQuote.reserveUsd) blockers.push("Image reserve quote unavailable.");

console.log(JSON.stringify({ preflight: checks, blockers, readyForPaidRun: blockers.length === 0 }, null, 2));
if (blockers.length) process.exitCode = 1;