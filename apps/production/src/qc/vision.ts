import { z } from "zod";
import type { VisualAnswer } from "./review.ts";

const visionCheckSchema = z.object({
  item: z.string().min(3),
  answer: z.enum(["pass", "fail", "not_visible"]),
  evidence: z.string().min(8),
  confidence: z.number().min(0).max(1).optional(),
  repair: z.string().min(8).optional(),
});

const visionBodySchema = z.object({
  checks: z.array(visionCheckSchema).min(1),
});

export class VisionReviewError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VisionReviewError";
  }
}

export interface QcPacketImage {
  label: string;
  mimeType: string;
  bytes: Buffer;
}

export interface QcPacket {
  reviewer: "qc-reviewer";
  sawGenerationPrompt: false;
  checklist: Array<{ item: string; mustPass: boolean }>;
  images: Array<{ label: string; mimeType: string }>;
}

/** The packet carries images and checklist items. It has no field for a generation prompt. */
export function buildQcPacket(input: {
  checklist: Array<{ item: string; mustPass: boolean }>;
  images: QcPacketImage[];
  generationPrompt?: string;
}): QcPacket {
  if (input.generationPrompt) {
    throw new VisionReviewError("The vision reviewer must not receive the generation prompt.");
  }
  if (!input.images.length) {
    throw new VisionReviewError("The vision reviewer has no image to inspect.");
  }
  return {
    reviewer: "qc-reviewer",
    sawGenerationPrompt: false,
    checklist: input.checklist.map((item) => ({ item: item.item, mustPass: item.mustPass })),
    images: input.images.map((image) => ({ label: image.label, mimeType: image.mimeType })),
  };
}

export function parseVisionReview(raw: unknown): VisualAnswer[] {
  const parsed = visionBodySchema.safeParse(raw);
  if (!parsed.success) {
    throw new VisionReviewError("The vision reviewer response did not match the checklist schema.");
  }
  return parsed.data.checks.map((check) => ({
    item: check.item,
    answer: check.answer,
    evidence: check.evidence,
    confidence: check.confidence,
    repair: check.repair,
  }));
}

export interface VisionReviewRequest {
  mode: "local" | "gemini";
  model: string;
  allowPaid: boolean;
  confirmPaid: boolean;
  packet: QcPacket;
  images: QcPacketImage[];
  fetchImpl?: typeof fetch;
  apiKey?: string;
  apiBase?: string;
}

/**
 * Gemini vision is available only when the mode, paid flag, and confirmation are all set.
 * Local evaluation never calls fetch. A paid review is a separate budget from image generation
 * and is still refused unless those three switches are on.
 */
export async function requestVisionReview(input: VisionReviewRequest): Promise<{ available: boolean; paid: boolean; model: string; answers?: VisualAnswer[]; reason: string }> {
  if (input.mode !== "gemini" || !input.allowPaid || !input.confirmPaid) {
    return {
      available: false,
      paid: false,
      model: input.mode === "gemini" ? input.model : "local-pixel-qc",
      reason: "Vision QC is in non-paid local mode. No vision model request was sent.",
    };
  }
  if (!input.apiKey || !input.fetchImpl) {
    return { available: false, paid: false, model: input.model, reason: "The Gemini vision reviewer has no key or fetch implementation, so it was not called." };
  }
  const url = `${(input.apiBase ?? "https://generativelanguage.googleapis.com").replace(/\/+$/, "")}/v1beta/models/${input.model}:generateContent`;
  const body = {
    contents: [{
      role: "user",
      parts: [
        { text: `Review the attached images against this checklist. Return JSON {"checks":[{"item","answer","evidence","confidence","repair"}]}. Answers are pass, fail, or not_visible. Do not pass an item you cannot see. Checklist: ${JSON.stringify(input.packet.checklist)}` },
        ...input.images.map((image) => ({ inline_data: { mime_type: image.mimeType, data: image.bytes.toString("base64") }, label: image.label })),
      ],
    }],
  };
  const response = await input.fetchImpl(url, {
    method: "POST",
    headers: { "x-goog-api-key": input.apiKey, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new VisionReviewError(`The vision reviewer returned HTTP ${response.status}.`);
  }
  const payload = await response.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  const text = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
  const jsonStart = text.indexOf("{");
  const jsonEnd = text.lastIndexOf("}");
  if (jsonStart < 0 || jsonEnd < jsonStart) throw new VisionReviewError("The vision reviewer response did not match the checklist schema.");
  return { available: true, paid: true, model: input.model, answers: parseVisionReview(JSON.parse(text.slice(jsonStart, jsonEnd + 1))), reason: "Gemini vision reviewed the images." };
}
