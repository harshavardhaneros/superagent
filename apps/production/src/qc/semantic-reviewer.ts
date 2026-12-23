import { assertPromptAbsent } from "./packet.ts";
import type { IndependentChecklistItem } from "./checklist-v2.ts";
import { markSideEvidenceAcceptable, markSideUncertifiedEvidence } from "./mark-evidence.ts";
import { SCREEN_SIDES, stitchedFace } from "./mark-view.ts";
import { inspectLlamaRuntime, RUNTIME_LIMITS, type RuntimeState } from "./llama-runtime.ts";
import { runMtmdReview } from "./llama-cpp-client.ts";

export interface SemanticAnswer {
  item: string;
  answer: "pass" | "fail" | "not_visible";
  evidence: string;
  confidence: number;
}

export interface SemanticCollection {
  runtimeState: RuntimeState | "inference_timeout" | "invalid_model_response";
  runtimeReady: boolean;
  answers: SemanticAnswer[];
  instruction: string;
  durationMs?: number;
  peakRssKiB?: number | null;
}

const ANSWERS = new Set(["pass", "fail", "not_visible"]);

export interface SingleItemResponse {
  answer: "pass" | "fail" | "not_visible";
  evidence: string;
  confidence: number;
}

export interface OrderedRequest {
  position: number;
  itemId: string;
  item: IndependentChecklistItem;
}

/** Stable order for this request. The position is not sent to the model as an id. */
export function orderedRequests(items: IndependentChecklistItem[]): OrderedRequest[] {
  return items.map((item, index) => ({ position: index + 1, itemId: item.item, item }));
}

/**
 * One visual question. The checklist id is intentionally absent.
 * The older multi-id prompt remains available as reviewerInstruction for comparison only.
 */
export function singleItemInstruction(item: IndependentChecklistItem, options?: { crops?: boolean }): string {
  const lines = [
    "The first image is the picture under review. The second image is the approved reference.",
    `Question: ${item.description}`,
    `Judge this visible requirement: ${item.expected}`,
    "Answer only from what is visible. If the fact is hidden, cropped, or ambiguous, use not_visible.",
    "Do not invent observations. Do not give an overall approval.",
  ];
  if (item.item === "mark_side" || item.item === "identifying_marks_own_side") {
    lines.push(SCREEN_SIDES.screenLeft, SCREEN_SIDES.screenRight, SCREEN_SIDES.anatomical);
    lines.push("Compare the mark's screen side with the reference. If the mark cannot be located, use not_visible and explain occlusion, framing, or unclear orientation.");
  }
  if (options?.crops) {
    lines.push("Each image is the face enlarged and split. Its left part is viewer-left and its right part is viewer-right. The first image is under review. The second is the reference. The split is not a label of where the mark is.");
  }
  lines.push('Return one JSON object and no other text: {"answer":"pass","evidence":"what is visible","confidence":0.5}');
  lines.push("answer is pass, fail, or not_visible. confidence is a number from 0 to 1. Do not number the question.");
  return lines.join("\n");
}

/** Checklist text only. The generation prompt is never an argument. */
export function reviewerInstruction(items: IndependentChecklistItem[]): string {
  const lines = items.map((item) => `- ${item.item}: ${item.description} Required visible evidence: ${item.expected}.`);
  return [
    "Compare the pictures. The first image is the picture under review. Each following image is an approved reference, in the order given.",
    "Judge only what is visible in those pictures. If a fact is hidden, cropped, or ambiguous, use not_visible.",
    "Do not invent observations. Do not give an overall approval.",
    "Return one JSON object and no other text:",
    '{"items":[{"item":"<id>","answer":"pass","evidence":"<what is visible>","confidence":0.5}]}',
    "answer is pass, fail, or not_visible. confidence is a number from 0 to 1. Include every id below exactly once.",
    ...lines,
  ].join("\n");
}

export function semanticItems(checklist: IndependentChecklistItem[]): IndependentChecklistItem[] {
  return checklist.filter((item) => item.checkable && item.kind !== "technical");
}

const MARK_SIDE_ITEMS = new Set(["mark_side", "identifying_marks_own_side"]);

export function sanitizeMarkSideResponse(itemId: string, response: SingleItemResponse): SingleItemResponse {
  if (!MARK_SIDE_ITEMS.has(itemId)) return response;
  const valid = markSideEvidenceAcceptable(response.answer, response.evidence);
  if (valid.ok) return response;
  return {
    answer: "not_visible",
    evidence: markSideUncertifiedEvidence(valid.reason, response.answer, response.evidence),
    confidence: 0,
  };
}

export function attachChecklistId(itemId: string, response: SingleItemResponse): SemanticAnswer {
  const sanitized = sanitizeMarkSideResponse(itemId, response);
  return { item: itemId, answer: sanitized.answer, evidence: sanitized.evidence, confidence: sanitized.confidence };
}

/** One answer object. Any item field from the model is ignored. Extra objects are rejected. */
export function parseSingleItemResponse(text: string): SingleItemResponse {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("The model response is not JSON.");
  const slice = text.slice(start, end + 1);
  if (slice.indexOf("{", 1) !== -1 && !slice.includes('"items"') && slice.lastIndexOf("{") !== start) {
    throw new Error("The model returned more than one response object.");
  }
  const parsed = JSON.parse(slice) as { items?: unknown; answer?: unknown; evidence?: unknown; confidence?: unknown };
  const objects = Array.isArray(parsed.items) ? parsed.items : [parsed];
  if (objects.length !== 1) throw new Error("The model returned more than one response object.");
  const entry = objects[0];
  if (!entry || typeof entry !== "object") throw new Error("The model response is empty.");
  const body = entry as { answer?: unknown; evidence?: unknown; confidence?: unknown };
  if (typeof body.answer !== "string" || !ANSWERS.has(body.answer)) throw new Error("Invalid answer.");
  if (typeof body.evidence !== "string" || body.evidence.trim().length < 8) throw new Error("Missing evidence.");
  if (typeof body.confidence !== "number" || body.confidence < 0 || body.confidence > 1) throw new Error("Invalid confidence.");
  return { answer: body.answer as SingleItemResponse["answer"], evidence: body.evidence.trim(), confidence: body.confidence };
}

export function parseReviewerJson(text: string, expectedIds: string[]): SemanticAnswer[] {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("The model response is not JSON.");
  const parsed = JSON.parse(text.slice(start, end + 1)) as { items?: unknown };
  if (!Array.isArray(parsed.items)) throw new Error("The model response has no items array.");
  const seen = new Set<string>();
  const answers: SemanticAnswer[] = [];
  for (const entry of parsed.items) {
    if (!entry || typeof entry !== "object") throw new Error("A checklist item is not an object.");
    const item = entry as { item?: unknown; answer?: unknown; evidence?: unknown; confidence?: unknown };
    if (typeof item.item !== "string" || !expectedIds.includes(item.item)) throw new Error(`Unknown checklist item: ${String(item.item)}.`);
    if (seen.has(item.item)) throw new Error(`Duplicate checklist item: ${item.item}.`);
    if (typeof item.answer !== "string" || !ANSWERS.has(item.answer)) throw new Error(`Invalid answer for ${item.item}.`);
    if (typeof item.evidence !== "string" || item.evidence.trim().length < 8) throw new Error(`Missing evidence for ${item.item}.`);
    if (typeof item.confidence !== "number" || item.confidence < 0 || item.confidence > 1) throw new Error(`Invalid confidence for ${item.item}.`);
    seen.add(item.item);
    answers.push({ item: item.item, answer: item.answer as SemanticAnswer["answer"], evidence: item.evidence.trim(), confidence: item.confidence });
  }
  for (const id of expectedIds) {
    if (!seen.has(id)) throw new Error(`Missing checklist item: ${id}.`);
  }
  return answers;
}

function hiddenAnswers(items: IndependentChecklistItem[], evidence: string): SemanticAnswer[] {
  return items.map((item) => ({ item: item.item, answer: "not_visible" as const, evidence, confidence: 0 }));
}

/**
 * Builds the isolated review request and, when the CPU runtime is healthy, runs one inference.
 * A failed runtime returns not_visible and does not start the model. A bad response is not retried.
 */
export function reviewImages(item: IndependentChecklistItem, images: Buffer[], crops: boolean): Buffer[] {
  if (!crops || item.item !== "mark_side" || images.length < 2) return images;
  return [stitchedFace(images[0]!), stitchedFace(images[1]!)];
}

export async function collectSemanticAnswers(input: {
  checklist: IndependentChecklistItem[];
  images: Buffer[];
  forbiddenText?: string;
  crops?: boolean;
  run?: (prompt: string, images: Buffer[]) => Promise<{ stdout: string; durationMs: number; peakRssKiB: number | null }>;
  inspect?: () => Promise<{ state: RuntimeState; detail: string }>;
}): Promise<SemanticCollection> {
  const items = semanticItems(input.checklist);
  const requests = orderedRequests(items);
  const instruction = requests.map((request) => singleItemInstruction(request.item, { crops: input.crops })).join("\n\n");
  assertPromptAbsent({ instruction }, input.forbiddenText);
  const inspection = input.inspect ? await input.inspect() : await inspectLlamaRuntime();
  if (inspection.state !== "available") {
    return {
      runtimeState: inspection.state,
      runtimeReady: false,
      answers: hiddenAnswers(items, "The CPU reviewer is unavailable, so this semantic check was not judged from the picture."),
      instruction,
    };
  }
  const run = input.run ?? (async (prompt: string, images: Buffer[]) => {
    const result = await runMtmdReview({ prompt, images, timeoutMs: RUNTIME_LIMITS.timeoutMs });
    return result;
  });
  const answers: SemanticAnswer[] = [];
  let durationMs = 0;
  let peakRssKiB: number | null = null;
  let failed: "inference_timeout" | "invalid_model_response" | null = null;
  for (const request of requests) {
    if (failed) {
      answers.push({ item: request.itemId, answer: "not_visible", evidence: "An earlier reviewer response was unusable, so this item was not sent again.", confidence: 0 });
      continue;
    }
    const prompt = singleItemInstruction(request.item, { crops: input.crops });
    let raw: { stdout: string; durationMs: number; peakRssKiB: number | null };
    try {
      raw = await run(prompt, reviewImages(request.item, input.images, input.crops === true));
    } catch (error) {
      const message = error instanceof Error ? error.message : "inference failed";
      if (message.includes("timed out")) {
        failed = "inference_timeout";
        answers.push({ item: request.itemId, answer: "not_visible", evidence: "The CPU reviewer timed out, so this semantic check was not judged from the picture.", confidence: 0 });
        continue;
      }
      throw error;
    }
    durationMs += raw.durationMs;
    peakRssKiB = Math.max(peakRssKiB ?? 0, raw.peakRssKiB ?? 0) || raw.peakRssKiB;
    try {
      answers.push(attachChecklistId(request.itemId, parseSingleItemResponse(raw.stdout)));
    } catch {
      failed = "invalid_model_response";
      answers.push({ item: request.itemId, answer: "not_visible", evidence: "The CPU reviewer returned an unusable response, so this semantic check was not judged from the picture.", confidence: 0 });
    }
  }
  if (failed) {
    return {
      runtimeState: failed,
      runtimeReady: false,
      answers: hiddenAnswers(items, failed === "inference_timeout"
        ? "The CPU reviewer timed out, so this semantic check was not judged from the picture."
        : "The CPU reviewer returned an unusable response, so this semantic check was not judged from the picture."),
      instruction,
      durationMs,
      peakRssKiB,
    };
  }
  return { runtimeState: "available", runtimeReady: true, answers, instruction, durationMs, peakRssKiB };
}
