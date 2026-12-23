import { assertPromptAbsent, type ReviewerRequest } from "./packet.ts";
import type { VisualAnswer } from "./review.ts";
import { parseVisionReview, VisionReviewError } from "./vision.ts";

export const PRODUCTION_VISION_MODEL = "qwen3-vl:32b";
export const VISION_NUM_CTX = 16384;

const REFERENCE_DEPENDENT = new Set([
  "identity_matches_reference",
  "mark_side",
  "hair_style",
  "skin_tone",
  "eye_colour",
  "age_appearance",
]);

export interface OllamaSemanticCall {
  model: string;
  endpoint: string;
  inspectedImages: boolean;
  answers: VisualAnswer[];
  loadDurationMs: number | null;
  evalDurationMs: number | null;
  totalDurationMs: number | null;
  promptEvalDurationMs: number | null;
  reason: string;
}

/** The exact JSON body posted to Ollama. It carries image bytes and no generation prompt. */
export function buildOllamaSemanticBody(request: ReviewerRequest, model = PRODUCTION_VISION_MODEL): Record<string, unknown> {
  if (!request.images.length) {
    throw new VisionReviewError("The vision reviewer has no image to inspect.");
  }
  const checklist = request.packet.checklist.map((item) => ({
    item: item.item,
    must_pass: item.mustPass,
    criterion: item.criterion ?? null,
  }));
  const imageNotes = request.images.map((image, index) => `Image ${index + 1} is ${image.label}.`);
  const body = {
    model,
    stream: false,
    think: false,
    keep_alive: "10m",
    format: {
      type: "object",
      properties: {
        checks: {
          type: "array",
          items: {
            type: "object",
            properties: {
              item: { type: "string" },
              must_pass: { type: "boolean" },
              answer: { type: "string", enum: ["pass", "fail", "not_visible"] },
              evidence: { type: "string" },
              confidence: { type: "number" },
            },
            required: ["item", "must_pass", "answer", "evidence", "confidence"],
          },
        },
      },
      required: ["checks"],
    },
    options: { temperature: 0, num_ctx: VISION_NUM_CTX, num_predict: 2048 },
    messages: [{
      role: "user",
      content: [
        "You are an independent image reviewer. Judge only the attached images.",
        "Return one JSON object with a checks array.",
        "Every checklist item needs item, must_pass copied from the checklist, answer, evidence, and confidence.",
        "answer is pass, fail, or not_visible. confidence is a number from 0 to 1.",
        "Use not_visible when the detail is too small, cropped away, or contradicted across the views. Do not guess a mole or an expression into existence.",
        "Technical measurements are support only. A numeric threshold is not proof.",
        "SCREEN-LEFT and SCREEN-RIGHT name the viewer's left and right while the person faces the camera.",
        "Her own left cheek is SCREEN-RIGHT when she faces the camera.",
        ...imageNotes,
        `Checklist: ${JSON.stringify(checklist)}`,
        `Target criteria: ${JSON.stringify(request.packet.targetCriteria)}`,
        `Technical measurements: ${JSON.stringify(request.packet.technicalResults)}`,
      ].join("\n"),
      images: request.images.map((image) => image.bytes.toString("base64")),
    }],
  };
  assertPromptAbsent(body);
  return body;
}

export function parseOllamaSemanticContent(content: string, checklist: Array<{ item: string; mustPass: boolean }>): VisualAnswer[] {
  const jsonStart = content.indexOf("{");
  const jsonEnd = content.lastIndexOf("}");
  if (jsonStart < 0 || jsonEnd < jsonStart) {
    throw new VisionReviewError("The vision reviewer response did not match the checklist schema.");
  }
  const raw = JSON.parse(content.slice(jsonStart, jsonEnd + 1)) as { checks?: Array<{ item?: string; must_pass?: boolean }> };
  const answers = parseVisionReview(raw);
  if (answers.length !== checklist.length) {
    throw new VisionReviewError("The reviewer must return exactly one answer for every checklist item.");
  }
  for (const item of checklist) {
    const found = answers.filter((answer) => answer.item === item.item);
    if (found.length !== 1) {
      throw new VisionReviewError(`The reviewer must return exactly one answer for ${item.item}.`);
    }
    const declared = raw.checks?.find((check) => check.item === item.item);
    if (declared?.must_pass !== item.mustPass) {
      throw new VisionReviewError(`The reviewer returned the wrong must_pass value for ${item.item}.`);
    }
    if (found[0]!.confidence === undefined || found[0]!.confidence < 0 || found[0]!.confidence > 1) {
      throw new VisionReviewError(`The reviewer answer for ${item.item} needs a confidence from 0 to 1.`);
    }
    if (found[0]!.evidence.trim().length < 8) {
      throw new VisionReviewError(`The reviewer answer for ${item.item} needs visual evidence.`);
    }
  }
  return answers;
}

/** Identity checks cannot pass when no approved reference image was attached. */
export function guardMissingReferences(answers: VisualAnswer[], request: ReviewerRequest): VisualAnswer[] {
  const hasReference = request.images.some((image) => /approved/i.test(image.label));
  if (hasReference) return answers;
  return answers.map((answer) => REFERENCE_DEPENDENT.has(answer.item)
    ? { ...answer, answer: "not_visible" as const, confidence: 0, evidence: "No approved reference image was attached, so this comparison was not judged." }
    : answer);
}

export async function requestOllamaSemanticReview(input: {
  request: ReviewerRequest;
  model?: string;
  endpoint?: string;
  fetchImpl?: typeof fetch;
  generationPrompt?: string;
  timeoutMs?: number;
}): Promise<OllamaSemanticCall> {
  const model = input.model ?? PRODUCTION_VISION_MODEL;
  if (model !== PRODUCTION_VISION_MODEL) {
    throw new VisionReviewError("The production semantic reviewer is qwen3-vl:32b.");
  }
  const endpoint = (input.endpoint ?? "http://127.0.0.1:11434").replace(/\/+$/, "");
  const body = buildOllamaSemanticBody(input.request, model);
  if (input.generationPrompt) assertPromptAbsent(body, input.generationPrompt);
  const serialized = JSON.stringify(body);
  if (input.generationPrompt && serialized.includes(input.generationPrompt)) {
    throw new VisionReviewError("The reviewer request contains the generation prompt.");
  }
  const fetchImpl = input.fetchImpl ?? fetch;
  const response = await fetchImpl(`${endpoint}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: serialized,
    signal: AbortSignal.timeout(input.timeoutMs ?? 300_000),
  });
  if (!response.ok) {
    throw new VisionReviewError(`The local vision reviewer returned HTTP ${response.status}.`);
  }
  const payload = await response.json() as {
    message?: { content?: string };
    load_duration?: number;
    eval_duration?: number;
    total_duration?: number;
    prompt_eval_duration?: number;
  };
  const content = payload.message?.content ?? "";
  const answers = guardMissingReferences(parseOllamaSemanticContent(content, input.request.packet.checklist), input.request);
  return {
    model,
    endpoint,
    inspectedImages: true,
    answers,
    loadDurationMs: nanosToMs(payload.load_duration),
    evalDurationMs: nanosToMs(payload.eval_duration),
    totalDurationMs: nanosToMs(payload.total_duration),
    promptEvalDurationMs: nanosToMs(payload.prompt_eval_duration),
    reason: "qwen3-vl:32b inspected the attached images.",
  };
}

function nanosToMs(value: number | undefined): number | null {
  return typeof value === "number" ? Math.round(value / 1_000_000) : null;
}
