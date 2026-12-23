import { decodePng, encodeRgbPng } from "../image/png.ts";
import type { QcReport, QcVerdict } from "../schemas.ts";
import { faceCrop, decodePortrait } from "./pixels.ts";
import { verdictFrom, type VisualAnswer } from "./review.ts";
import { VisionReviewError, type QcPacketImage } from "./vision.ts";

const FORBIDDEN_KEYS = new Set([
  "prompt",
  "prompttext",
  "generationprompt",
  "generation",
  "reasoning",
  "hiddenthought",
  "chainofthought",
]);

export interface QcChecklistItem {
  item: string;
  mustPass: boolean;
  kind: "technical" | "identity" | "continuity" | "composition" | "lighting";
  criterion?: string;
}

export interface ReviewerPacket {
  reviewer: "qc-reviewer";
  sawGenerationPrompt: false;
  checklist: QcChecklistItem[];
  images: Array<{ label: string; mimeType: string }>;
  faceCrops: Array<{ label: "SCREEN-LEFT" | "SCREEN-RIGHT" | "REFERENCE-SCREEN-LEFT" | "REFERENCE-SCREEN-RIGHT"; bounds: { x: number; y: number; width: number; height: number } }>;
  technicalResults: Array<{ item: string; answer: string; evidence: string }>;
  targetCriteria: string[];
}

export interface ReviewerRequest {
  packet: ReviewerPacket;
  images: QcPacketImage[];
}

/** Builds the reviewer request. A generation prompt, under any nested key, is refused. */
export function getQcPacket(input: {
  checklist: QcChecklistItem[];
  images: QcPacketImage[];
  technicalResults: Array<{ item: string; answer: string; evidence: string }>;
  targetCriteria: string[];
  generationPrompt?: string;
  extra?: unknown;
}): ReviewerRequest {
  if (input.generationPrompt) {
    throw new VisionReviewError("The vision reviewer must not receive the generation prompt.");
  }
  assertPromptAbsent(input.extra);
  const crops = input.images.flatMap((image) => labelledCrops(image));
  const packet: ReviewerPacket = {
    reviewer: "qc-reviewer",
    sawGenerationPrompt: false,
    checklist: input.checklist.map((item) => ({ item: item.item, mustPass: item.mustPass, kind: item.kind, criterion: item.criterion })),
    images: input.images.map((image) => ({ label: image.label, mimeType: image.mimeType })),
    faceCrops: crops.map((crop) => ({ label: crop.label, bounds: crop.bounds })),
    technicalResults: input.technicalResults.map((result) => ({ item: result.item, answer: result.answer, evidence: result.evidence })),
    targetCriteria: [...input.targetCriteria],
  };
  const request = { packet, images: [...input.images, ...crops.map((crop) => ({ label: crop.label, mimeType: "image/png" as const, bytes: crop.bytes }))] };
  assertPromptAbsent(request.packet);
  return request;
}

export function serializeReviewerRequest(request: ReviewerRequest): string {
  const body = {
    packet: request.packet,
    images: request.images.map((image) => ({ label: image.label, mimeType: image.mimeType, byteLength: image.bytes.length })),
  };
  assertPromptAbsent(body);
  return JSON.stringify(body);
}

/** Every checklist item must be answered. This does not write an approval. */
export function submitQcVerdict(input: {
  assetId: string;
  checklist: Array<{ item: string; mustPass: boolean }>;
  answers: VisualAnswer[];
  createdAt?: string;
}): { report: Pick<QcReport, "assetId" | "verdict" | "answers" | "reviewer" | "sawGenerationPrompt">; approvalWritten: false } {
  const answers = input.checklist.map((item) => {
    const found = input.answers.filter((answer) => answer.item === item.item);
    if (found.length !== 1) {
      throw new VisionReviewError(`The reviewer must return exactly one answer for ${item.item}.`);
    }
    const answer = found[0]!;
    if (answer.confidence === undefined || answer.confidence < 0 || answer.confidence > 1) {
      throw new VisionReviewError(`The reviewer answer for ${item.item} needs a confidence from 0 to 1.`);
    }
    return {
      item: item.item,
      mustPass: item.mustPass,
      answer: answer.answer,
      evidence: answer.evidence,
      source: "vision" as const,
      confidence: answer.confidence,
      repair: answer.repair,
    };
  });
  const verdict: QcVerdict = verdictFrom(answers);
  return {
    approvalWritten: false,
    report: {
      assetId: input.assetId,
      verdict,
      answers,
      reviewer: "qc-reviewer",
      sawGenerationPrompt: false,
    },
  };
}

export function assertPromptAbsent(value: unknown, forbiddenText?: string): void {
  const seen = new Set<unknown>();
  const visit = (current: unknown, key?: string): void => {
    if (key && FORBIDDEN_KEYS.has(key.toLowerCase())) {
      throw new VisionReviewError(`The reviewer request contains a forbidden field: ${key}.`);
    }
    if (typeof current === "string") {
      if (forbiddenText && forbiddenText.length > 12 && current.includes(forbiddenText)) {
        throw new VisionReviewError("The reviewer request contains the generation prompt.");
      }
      if (/generation prompt|hidden prompt|chain of thought/i.test(current) && key !== "evidence" && key !== "criterion" && key !== "reason") {
        throw new VisionReviewError("The reviewer request contains generation-prompt language.");
      }
      return;
    }
    if (!current || typeof current !== "object") return;
    if (seen.has(current)) return;
    seen.add(current);
    if (current instanceof Buffer || current instanceof Uint8Array) return;
    if (Array.isArray(current)) {
      for (const entry of current) visit(entry);
      return;
    }
    for (const [childKey, child] of Object.entries(current as Record<string, unknown>)) visit(child, childKey);
  };
  visit(value);
}

function labelledCrops(image: QcPacketImage): Array<{ label: "SCREEN-LEFT" | "SCREEN-RIGHT"; bounds: { x: number; y: number; width: number; height: number }; bytes: Buffer }> {
  if (!image.label.startsWith("generated")) return [];
  const decoded = decodePortrait(image.bytes);
  if (!decoded) return [];
  const face = faceCrop(decoded, "face");
  if (!face) return [];
  const crop = decodePng(face.bytes);
  const mid = Math.max(1, Math.floor(crop.width / 2));
  const leftWidth = mid;
  const rightWidth = crop.width - mid;
  const left = encodeRgbPng(leftWidth, crop.height, (x, y) => pixel(crop, x, y));
  const right = encodeRgbPng(rightWidth, crop.height, (x, y) => pixel(crop, x + mid, y));
  return [
    { label: "SCREEN-LEFT", bounds: { x: face.bounds.x, y: face.bounds.y, width: leftWidth, height: crop.height }, bytes: left },
    { label: "SCREEN-RIGHT", bounds: { x: face.bounds.x + mid, y: face.bounds.y, width: rightWidth, height: crop.height }, bytes: right },
  ];
}

function pixel(image: ReturnType<typeof decodePng>, x: number, y: number): [number, number, number] {
  const index = (y * image.width + x) * 3;
  return [image.rgb[index] ?? 0, image.rgb[index + 1] ?? 0, image.rgb[index + 2] ?? 0];
}
