import { expandReviewerImages } from "./face-crops.ts";
import { markSideEvidenceAcceptable, markSideUncertifiedEvidence } from "./mark-evidence.ts";
import { assertPromptAbsent } from "./packet.ts";
import type { ReviewerPayload } from "./reviewer-host.ts";
import { VisionReviewError, parseVisionReview } from "./vision.ts";
import type { VisualAnswer } from "./review.ts";

import { pricingForVisionModel, REFERENCE_V2_VISION_MODEL, resolveVisionQcModel } from "./vision-model.ts";

/** Default independent vision model (reference v2: gemini-3.1-pro-preview). Not the Nano Banana generation model. */
export const QC_VISION_MODEL = REFERENCE_V2_VISION_MODEL;

/** @deprecated Use pricingForVisionModel(model) for quotes. Kept for older reports that cite flash rates. */
export const INPUT_USD_PER_MILLION = 1.5;
export const OUTPUT_USD_PER_MILLION = 9;
export const IMAGE_INPUT_TOKENS = 1120;
export const ASSUMED_OUTPUT_TOKENS = 2048;
export const THINKING_BUDGET_TOKENS = 512;
export function visionPilotCapUsd(): number {
  const raw = process.env.EROS_VISION_PILOT_CAP_USD ?? process.env.EROS_PRJ_1147_VISION_CAP_USD;
  if (raw && Number.isFinite(Number(raw))) return Number(raw);
  if (process.env.EROS_PRJ_1147_FULL_LOOKDEV === "1") return 500;
  return 2;
}
export const PILOT_CAP_USD = 2;
export const PILOT_SAFETY_MARGIN = 2;

export interface VisionQuote {
  model: string;
  imageCount: number;
  imageTokens: number;
  textTokens: number;
  inputTokens: number;
  outputTokens: number;
  usd: number;
  ceiling: true;
  generatesImage: false;
}

export function quoteVisionReview(input: { imageCount: number; textTokens: number; outputTokens?: number; model?: string }): VisionQuote {
  if (input.imageCount < 1) throw new VisionReviewError("A vision quote needs at least the target image.");
  const model = input.model ?? resolveVisionQcModel();
  const rates = pricingForVisionModel(model);
  const imageTokens = input.imageCount * IMAGE_INPUT_TOKENS;
  const outputTokens = input.outputTokens ?? ASSUMED_OUTPUT_TOKENS + THINKING_BUDGET_TOKENS;
  const inputTokens = imageTokens + input.textTokens;
  const usd = (inputTokens * rates.inputUsdPerMillion + outputTokens * rates.outputUsdPerMillion) / 1_000_000;
  return {
    model,
    imageCount: input.imageCount,
    imageTokens,
    textTokens: input.textTokens,
    inputTokens,
    outputTokens,
    usd,
    ceiling: true,
    generatesImage: false,
  };
}

export function authorizeVisionSpend(input: { quoteUsd: number; spentUsd: number; authorized: boolean }): { allowed: boolean; reason: string } {
  if (!input.authorized) return { allowed: false, reason: "Paid vision execution is not authorized." };
  const cap = visionPilotCapUsd();
  if (!(input.quoteUsd > 0) || input.quoteUsd > cap || input.spentUsd + input.quoteUsd > cap) {
    return { allowed: false, reason: `The $${cap} vision cap would be exceeded.` };
  }
  return { allowed: true, reason: "The quote is inside the $2 pilot cap." };
}

export interface PreparedVisionRequest {
  model: string;
  endpoint: "generateContent";
  generatesImage: false;
  quote: VisionQuote;
  body: {
    contents: Array<{ role: "user"; parts: Array<{ text: string } | { inline_data: { mime_type: string; data: string } }> }>;
    generationConfig: {
      responseModalities: Array<"TEXT">;
      responseMimeType: "application/json";
      responseSchema: Record<string, unknown>;
      maxOutputTokens: number;
      thinkingConfig: { thinkingBudget: number };
    };
  };
}

/** Builds a text-only understanding request. It does not call the network. */
export function prepareVisionRequest(payload: ReviewerPayload, forbiddenText?: string, options?: { characterCard?: string; referenceView?: string; viewInstruction?: string; markSideInstruction?: string; model?: string }): PreparedVisionRequest {
  if (!payload.images.some((image) => image.role === "target" && image.bytes.length > 0)) {
    throw new VisionReviewError("The vision request has no target image bytes.");
  }
  const images = expandReviewerImages(payload.images);
  const checklist = payload.packet.checklist.map((item) => ({
    item: item.item,
    expected: item.expected,
    checkable: item.checkable,
    mustPass: item.mustPass,
  }));
  const instruction = [
    `You are qc-reviewer. Judge only the attached pictures and the character card. You do not receive the image recipe text.`,
    `Packet ${payload.packet.packetId}. Target ${payload.packet.asset.assetId} revision ${payload.packet.asset.revision}.`,
    options?.characterCard ? `Character card: ${options.characterCard}` : "",
    options?.referenceView ? `Reference view: ${options.referenceView.replaceAll("_", " ")}.` : "",
    options?.referenceView === "profile"
      ? "Profile: state which direction the face points (screen-left or screen-right). If the required own-right eyebrow is outside the visible frame, answer mark_side not_visible with orientation evidence — do not fail solely because the brow is off-frame."
      : "",
    options?.viewInstruction ?? "",
    options?.markSideInstruction ?? "",
    `Return one JSON object {"checks":[{"item","answer","evidence","confidence"}]}. Do not wrap that object in an array.`,
    `Answers are only pass, fail, or not_visible. Confidence is a decimal from 0.0 to 1.0, not a 1 to 5 score. Evidence must name what you see.`,
    `Keep each evidence string under 240 characters.`,
    `Each image is preceded by a text label naming its role. Read the label before judging that image.`,
    `Inspect the full-frame reference view first for face visibility, identity, hair, and orientation. Use labelled eyebrow crops only for fine mark_side detail.`,
    `Do not answer the whole face or identity as not_visible when the face is clearly visible in the full-frame image.`,
    `For mark_side: inspect labelled eyebrow crops AND the full-frame face for cheeks or under-eye marks. Distinguish mark tissue from shadow or hair.`,
    `Every mark_side pass or fail MUST state both screen-side (screen-left/screen-right or image-left/image-right) AND own-side (own-left/own-right or her/his own left/right).`,
    `Use not_visible when the region is occluded, off-frame, or side cannot be established — explain which.`,
    `Pass only when the required mark is on the correct own-side; fail for wrong-side or clearly absent required mark.`,
    `Do not invent a pass because the character card asks for a mark.`,
    `Checklist: ${JSON.stringify(checklist)}`,
  ].filter(Boolean).join(" ");
  const body = {
    contents: [{
      role: "user" as const,
      parts: [
        ...images.flatMap((image, index) => [
          { text: `Image ${index + 1}: ${image.role} — ${image.label} (asset ${image.assetId}).` },
          { inline_data: { mime_type: image.mimeType, data: image.bytes.toString("base64") } },
        ]),
        { text: `${instruction} Total images: ${images.length}.` },
      ],
    }],
    generationConfig: {
      responseModalities: ["TEXT" as const],
      responseMimeType: "application/json" as const,
      responseSchema: {
        type: "OBJECT",
        required: ["checks"],
        properties: {
          checks: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              required: ["item", "answer", "evidence", "confidence"],
              properties: {
                item: { type: "STRING" },
                answer: { type: "STRING", enum: ["pass", "fail", "not_visible"] },
                evidence: { type: "STRING" },
                confidence: { type: "NUMBER" },
              },
            },
          },
        },
      },
      maxOutputTokens: ASSUMED_OUTPUT_TOKENS,
      thinkingConfig: { thinkingBudget: THINKING_BUDGET_TOKENS },
    },
  };
  assertPromptAbsent(body, forbiddenText);
  const textTokens = Math.ceil(instruction.length / 4);
  const model = options?.model ?? resolveVisionQcModel();
  return {
    model,
    endpoint: "generateContent",
    generatesImage: false,
    quote: quoteVisionReview({ imageCount: images.length, textTokens, model }),
    body,
  };
}

export async function executeVisionReview(input: {
  request: PreparedVisionRequest;
  authorized: boolean;
  spentUsd: number;
  apiKey?: string;
  apiBase?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  onRawBody?: (bodyText: string) => void;
}): Promise<
  | { called: false; reason: string }
  | { called: true; accepted: false; model: string; modelVersion?: string | null; latencyMs: number; rawText: string; finishReason: string | null; usage: VisionUsage; costUsd: number | null; reason: string }
  | { called: true; accepted: true; model: string; modelVersion?: string | null; latencyMs: number; answers: VisualAnswer[]; rawText: string; finishReason: string | null; usage: VisionUsage; costUsd: number | null }
> {
  const gate = authorizeVisionSpend({ quoteUsd: input.request.quote.usd, spentUsd: input.spentUsd, authorized: input.authorized });
  const fetchImpl = input.fetchImpl ?? fetch;
  if (!gate.allowed || !input.apiKey) {
    return { called: false, reason: gate.allowed ? "The vision reviewer has no key, so it was not called." : gate.reason };
  }
  if (input.request.generatesImage || input.request.endpoint !== "generateContent") {
    throw new VisionReviewError("The vision reviewer must use the text understanding endpoint.");
  }
  const url = `${(input.apiBase ?? "https://generativelanguage.googleapis.com").replace(/\/+$/, "")}/v1beta/models/${input.request.model}:generateContent`;
  const started = Date.now();
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: "POST",
      headers: { "x-goog-api-key": input.apiKey, "content-type": "application/json" },
      body: JSON.stringify(input.request.body),
      signal: AbortSignal.timeout(input.timeoutMs ?? 60_000),
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    if (name === "TimeoutError" || name === "AbortError") throw new VisionReviewError("The vision reviewer timed out. The call is not retried.");
    throw new VisionReviewError("The vision reviewer request failed. The call is not retried.");
  }
  const bodyText = await response.text();
  const latencyMs = Date.now() - started;
  input.onRawBody?.(bodyText);
  if (response.status === 429) throw new VisionReviewError("The vision reviewer was rate limited. The call is not retried.");
  if (!response.ok) throw new VisionReviewError(`The vision reviewer returned HTTP ${response.status}. The call is not retried.`);
  let payload: unknown;
  try {
    payload = JSON.parse(bodyText);
  } catch {
    return { called: true, accepted: false, model: input.request.model, modelVersion: null, latencyMs, rawText: bodyText, finishReason: null, usage: {}, costUsd: null, reason: "The vision response was not JSON. The call is not retried." };
  }
  const modelVersion = typeof (payload as { modelVersion?: unknown }).modelVersion === "string" ? (payload as { modelVersion: string }).modelVersion : null;
  const captured = normalizeGeminiReview(payload);
  const costUsd = costFromUsage(captured.usage, input.request.model);
  if (!captured.review.ok) {
    return { called: true, accepted: false, model: input.request.model, modelVersion, latencyMs, rawText: captured.rawText, finishReason: captured.finishReason, usage: captured.usage, costUsd, reason: captured.review.reason };
  }
  return { called: true, accepted: true, model: input.request.model, modelVersion, latencyMs, answers: captured.review.answers, rawText: captured.rawText, finishReason: captured.finishReason, usage: captured.usage, costUsd };
}

export interface VisionCapture {
  rawText: string;
  finishReason: string | null;
  usage: VisionUsage;
  review: { ok: true; answers: VisualAnswer[] } | { ok: false; reason: string };
}

/**
 * Reads usage and text before any checklist parse.
 * A body that is not a complete checklist comes back as a rejection, never as a pass.
 * The first paid response was not saved, so this accepts the Gemini candidate envelope
 * and the strict checks object. It does not invent answers for a missing item.
 */
export function normalizeGeminiReview(payload: unknown): VisionCapture {
  const body = asRecord(payload);
  const usage = (asRecord(body?.usageMetadata) ?? {}) as VisionUsage;
  const candidate = Array.isArray(body?.candidates) ? asRecord(body.candidates[0]) : undefined;
  const finishReason = typeof candidate?.finishReason === "string" ? candidate.finishReason : null;
  const parts = Array.isArray(asRecord(candidate?.content)?.parts) ? asRecord(candidate?.content)?.parts as unknown[] : [];
  const texts: string[] = [];
  for (const part of parts) {
    const record = asRecord(part);
    if (record && record.thought !== true && typeof record.text === "string") texts.push(record.text);
  }
  const rawText = texts.join("");
  if (finishReason && finishReason !== "STOP") {
    return { rawText, finishReason, usage, review: { ok: false, reason: `The vision response finished as ${finishReason} and is not a complete review.` } };
  }
  const parsed = extractJson(rawText);
  const checks = parsed ? findChecks(parsed) : null;
  if (!checks) {
    return { rawText, finishReason, usage, review: { ok: false, reason: "The vision response had no usable checklist JSON." } };
  }
  const answers: VisualAnswer[] = [];
  for (const check of checks) {
    const mapped = mapCheck(check);
    if (!mapped) {
      return { rawText, finishReason, usage, review: { ok: false, reason: "A checklist entry had an unsupported answer or no usable evidence." } };
    }
    if ("error" in mapped) {
      return { rawText, finishReason, usage, review: { ok: false, reason: mapped.error } };
    }
    if ("isolated" in mapped) {
      answers.push(mapped.answer);
      continue;
    }
    answers.push(mapped);
  }
  const seen = new Set<string>();
  for (const answer of answers) {
    if (seen.has(answer.item)) {
      return { rawText, finishReason, usage, review: { ok: false, reason: `The reviewer returned more than one answer for ${answer.item}.` } };
    }
    seen.add(answer.item);
  }
  try {
    const strict = parseVisionReview({ checks: answers });
    return { rawText, finishReason, usage, review: { ok: true, answers: strict } };
  } catch {
    return { rawText, finishReason, usage, review: { ok: false, reason: "The vision response did not match the checklist schema." } };
  }
}

function findChecks(value: unknown): unknown[] | null {
  if (Array.isArray(value)) {
    const nested = value.flatMap((entry) => findChecks(entry) ?? []);
    if (nested.length && nested.every((entry) => asRecord(entry)?.item)) return nested;
    if (value.every((entry) => asRecord(entry)?.item)) return value;
    return nested.length ? nested : null;
  }
  const record = asRecord(value);
  if (!record) return null;
  for (const key of ["checks", "answers"]) {
    if (Array.isArray(record[key])) return findChecks(record[key]) ?? (record[key] as unknown[]);
  }
  for (const nested of Object.values(record)) {
    const found = findChecks(nested);
    if (found?.length) return found;
  }
  return null;
}

type MapCheckResult = VisualAnswer | { error: string } | { isolated: true; answer: VisualAnswer } | null;

function mapCheck(value: unknown): MapCheckResult {
  const record = asRecord(value);
  if (!record || typeof record.item !== "string" || record.item.trim().length < 3) return null;
  const answer = String(record.answer ?? record.verdict ?? record.result ?? record.status ?? "").trim().toLowerCase();
  if (answer !== "pass" && answer !== "fail" && answer !== "not_visible") return null;
  const evidence = String(record.evidence ?? record.observation ?? record.reason ?? "").trim().slice(0, 300);
  if (evidence.length < 8) return null;
  if (record.item.trim() === "mark_side") {
    const valid = markSideEvidenceAcceptable(answer as "pass" | "fail" | "not_visible", evidence);
    if (!valid.ok) {
      const uncertified = markSideUncertifiedEvidence(valid.reason, answer, evidence);
      return {
        isolated: true,
        answer: {
          item: "mark_side",
          answer: "not_visible",
          evidence: uncertified,
          confidence: 0,
        },
      };
    }
  }
  if (record.confidence != null && record.confidence !== "") {
    const confidence = numeric(record.confidence);
    if (confidence == null) return { error: `The confidence for ${record.item} is outside 0 to 1, so the answer is not accepted.` };
    return { item: record.item.trim(), answer, evidence, confidence };
  }
  return { item: record.item.trim(), answer, evidence };
}

function extractJson(text: string): unknown {
  const stripped = text.replace(/```(?:json)?/gi, "").trim();
  try {
    return JSON.parse(stripped);
  } catch {
    const start = stripped.indexOf("{");
    const end = stripped.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    try {
      return JSON.parse(stripped.slice(start, end + 1));
    } catch {
      return null;
    }
  }
}

function numeric(value: unknown): number | undefined {
  const number = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : Number.NaN;
  return Number.isFinite(number) && number >= 0 && number <= 1 ? number : undefined;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

export interface VisionUsage {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
  totalTokenCount?: number;
}

/** Holds the unknown first-call bill at its pre-send quote. This is not a measured cost. */
export function remainingPilotBudget(input: { reservedUnpricedUsd: number; knownSpendUsd?: number }): { remainingUsd: number; withinCap: boolean } {
  const remainingUsd = PILOT_CAP_USD - input.reservedUnpricedUsd - (input.knownSpendUsd ?? 0);
  return { remainingUsd, withinCap: remainingUsd >= 0 };
}

export function costFromUsage(usage: VisionUsage, model = resolveVisionQcModel()): number | null {
  if (usage.promptTokenCount == null || (usage.candidatesTokenCount == null && usage.thoughtsTokenCount == null)) return null;
  const rates = pricingForVisionModel(model);
  const output = (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0);
  return (usage.promptTokenCount * rates.inputUsdPerMillion + output * rates.outputUsdPerMillion) / 1_000_000;
}
