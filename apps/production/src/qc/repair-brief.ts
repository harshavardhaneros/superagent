import { readFileSync } from "node:fs";
import { quoteImageCall, type PricingCatalog } from "../cost/pricing.ts";
import type { QcReport } from "../schemas.ts";
import { controlledRepairStep, type RepairPlan } from "./repair.ts";

export interface ExpressionRepairJob {
  assetId: string;
  expression: string;
  verdict: string;
  approval: string;
  submitted: false;
  replacesAsset: false;
  executionAuthorized: false;
  plan: RepairPlan;
  targetedEdit: { available: false; reason: string };
  alternativeModel: { configured: false; reason: string };
  correction: string;
  preserve: string[];
  failedItems: Array<{ item: string; evidence: string }>;
  estimate: { estimatedUsd: string | null; reserveUsd: string | null; referenceImageCount: number; imageSize: "1K" };
}

const PRESERVE = [
  "Keep the approved face, age read, skin tone, and shoulder-length wavy black hair.",
  "Keep the identifying mark on the character's own left cheek.",
  "Do not add a head tilt unless the expression card requires the head to move.",
  "Do not change framing, costume, or the background.",
];

/** Turns failed checklist evidence into a generation correction. It does not call a provider. */
export function expressionRepairJob(input: {
  assetId: string;
  expression: string;
  verdict: string;
  approval: string;
  answers: Array<{ item: string; answer: string; evidence: string }>;
  catalog: PricingCatalog;
  referenceImageCount?: number;
}): ExpressionRepairJob | null {
  if (input.verdict === "pass") return null;
  const failed = input.answers.filter((answer) => answer.answer === "fail");
  const correction = failed.length
    ? failed.map((answer) => `Correct ${answer.item}: ${answer.evidence}`).join(" ")
    : `The stored verdict is ${input.verdict}. No failed checklist line is available, so no correction text was invented.`;
  const plan = controlledRepairStep({
    verdict: input.verdict === "pass" || input.verdict === "fix" || input.verdict === "fail" ? input.verdict : "fail",
    completedAttempts: 0,
    maxAttempts: 4,
    sameRequestRepeated: false,
    promptRevised: false,
    editConfigured: false,
    alternativeModelConfigured: false,
    responseLost: false,
    executionAuthorized: false,
  });
  const referenceImageCount = input.referenceImageCount ?? 4;
  const quote = quoteImageCall({ catalog: input.catalog, modelId: "gemini-nano-banana-3", imageSize: "1K", referenceImageCount });
  return {
    assetId: input.assetId,
    expression: input.expression,
    verdict: input.verdict,
    approval: input.approval,
    submitted: false,
    replacesAsset: false,
    executionAuthorized: false,
    plan,
    targetedEdit: { available: false, reason: "Nano Banana 3 is called only to generate a full image. This client has no targeted-edit operation." },
    alternativeModel: { configured: false, reason: "Nano Banana 3 is the only selected image provider. An alternative model is unavailable." },
    correction,
    preserve: PRESERVE,
    failedItems: failed.map((answer) => ({ item: answer.item, evidence: answer.evidence })),
    estimate: { estimatedUsd: quote.estimatedUsd, reserveUsd: quote.reserveUsd, referenceImageCount, imageSize: "1K" },
  };
}

export function repairsFromStoredReports(input: {
  assets: Array<{ assetId: string; expression: string; verdict: string; approval: string; report?: QcReport }>;
  catalog: PricingCatalog;
}): ExpressionRepairJob[] {
  return input.assets.flatMap((asset) => {
    const job = expressionRepairJob({
      assetId: asset.assetId,
      expression: asset.expression,
      verdict: asset.verdict,
      approval: asset.approval,
      answers: asset.report?.answers ?? [],
      catalog: input.catalog,
    });
    return job ? [job] : [];
  });
}

export function loadPricingCatalog(path = "data/pricing/gemini-image.json"): PricingCatalog {
  return JSON.parse(readFileSync(path, "utf8")) as PricingCatalog;
}
