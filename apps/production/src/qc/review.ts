import { colourStats, decodePng, readJpegSize, readPngSize } from "../image/png.ts";
import { qcReportSchema, type BuiltPrompt, type QcReport, type QcVerdict } from "../schemas.ts";
import { colourDistance, cornerWatermark, marginTextScore, referenceColour, WATERMARK_DETECTOR_VERSION } from "./pixels.ts";

export interface MeasuredImage {
  readable: boolean;
  width?: number;
  height?: number;
  mimeType: string;
  byteLength: number;
  blank?: boolean;
  colour?: { meanR: number; meanG: number; meanB: number; luminanceStdDev: number; lab?: { L: number; a: number; b: number }; colourTemperature?: "warm" | "cool" | "mixed" };
  textLike?: boolean;
  watermark?: boolean;
  watermarkDetectorVersion?: typeof WATERMARK_DETECTOR_VERSION;
  decodeNote?: string;
}

export function measureImage(bytes: Buffer, mimeType: string): MeasuredImage {
  const base = { mimeType, byteLength: bytes.length, readable: false };
  try {
    if (mimeType === "image/png" || bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") {
      const size = readPngSize(bytes);
      if (!size) return { ...base, decodeNote: "PNG header is incomplete." };
      const decoded = decodePng(bytes);
      const colour = colourStats(decoded);
      return {
        ...base,
        readable: true,
        width: size.width,
        height: size.height,
        blank: colour.luminanceStdDev < 2,
        colour,
        textLike: marginTextScore(decoded) > 0.22,
        watermark: cornerWatermark(decoded),
        watermarkDetectorVersion: WATERMARK_DETECTOR_VERSION,
      };
    }
    if (mimeType === "image/jpeg" || (bytes[0] === 0xff && bytes[1] === 0xd8)) {
      const size = readJpegSize(bytes);
      if (!size) return { ...base, decodeNote: "JPEG size could not be read." };
      return { ...base, readable: true, width: size.width, height: size.height, decodeNote: "JPEG colour statistics are not decoded in this build." };
    }
  } catch (error) {
    return { ...base, decodeNote: error instanceof Error ? error.message : "Image decode failed." };
  }
  return { ...base, decodeNote: "Unsupported image type." };
}

export function expectedRatio(width: number, height: number, aspectRatio: string): boolean {
  const [w, h] = aspectRatio.split(":").map(Number);
  if (!w || !h) return false;
  const actual = width / height;
  const expected = w / h;
  return Math.abs(actual - expected) / expected < 0.08;
}

export interface VisualAnswer {
  item: string;
  answer: "pass" | "fail" | "not_visible";
  evidence: string;
  confidence?: number;
  repair?: string;
}

export interface VisualInspection {
  image: MeasuredImage;
  bytes: Buffer;
  references: Array<{ assetId: string; bytes: Buffer; purpose: string }>;
  items: BuiltPrompt["qcItems"];
}

/**
 * Semantic inspection is separate from generation. This default cannot see identity,
 * so identity items stay not_visible and the verdict becomes needs_person.
 */
export type VisualInspector = (input: VisualInspection) => VisualAnswer[];

export const unobservedVisualInspector: VisualInspector = (input) =>
  input.items
    .filter((item) => item.kind !== "technical")
    .map((item) => ({
      item: item.item,
      answer: "not_visible" as const,
      evidence: "No vision reviewer is configured, so this item was not judged from pixels.",
    }));

export function reviewImage(input: {
  assetId: string;
  measured: MeasuredImage;
  prompt: BuiltPrompt;
  visual: VisualAnswer[];
  references?: Array<{ bytes: Buffer; purpose: string }>;
  createdAt?: string;
}): QcReport {
  const answers = input.prompt.qcItems.map((item) => {
    if (item.kind === "technical" || item.item === "colour_match") {
      return { ...technicalAnswer(item.item, item.mustPass, input.measured, input.prompt, input.references), source: "deterministic" as const };
    }
    const visual = input.visual.find((answer) => answer.item === item.item);
    return {
      item: item.item,
      mustPass: item.mustPass,
      answer: visual?.answer ?? "not_visible",
      evidence: visual?.evidence ?? "The visual reviewer returned no evidence for this item.",
      source: "visual" as const,
      ...(visual?.confidence !== undefined ? { confidence: visual.confidence } : {}),
      ...(visual?.repair ? { repair: visual.repair } : {}),
    };
  });
  const verdict = verdictFrom(answers);
  const failed = answers.find((answer) => answer.mustPass && answer.answer === "fail");
  return qcReportSchema.parse({
    assetId: input.assetId,
    verdict,
    answers,
    reviewer: "qc-reviewer",
    sawGenerationPrompt: false,
    workflowState: workflowStateFrom(answers),
    repairHint: failed ? `Target only ${failed.item}: ${failed.evidence}` : undefined,
    createdAt: input.createdAt ?? new Date().toISOString(),
  });
}

function technicalAnswer(
  item: string,
  mustPass: boolean,
  measured: MeasuredImage,
  prompt: BuiltPrompt,
  references?: Array<{ bytes: Buffer; purpose: string }>,
) {
  if (item === "image_readable") {
    return { item, mustPass, answer: measured.readable ? "pass" as const : "fail" as const, evidence: measured.readable ? `Readable ${measured.width}x${measured.height} ${measured.mimeType}.` : measured.decodeNote ?? "Unreadable image." };
  }
  if (item === "aspect_ratio") {
    if (!measured.width || !measured.height) return { item, mustPass, answer: "fail" as const, evidence: "Dimensions are missing, so the aspect ratio cannot pass." };
    const ok = expectedRatio(measured.width, measured.height, prompt.aspectRatio);
    return { item, mustPass, answer: ok ? "pass" as const : "fail" as const, evidence: ok ? `${measured.width}x${measured.height} matches ${prompt.aspectRatio} within 8%.` : `${measured.width}x${measured.height} does not match ${prompt.aspectRatio}.` };
  }
  if (item === "not_blank") {
    if (measured.blank === undefined) return { item, mustPass, answer: "not_visible" as const, evidence: measured.decodeNote ?? "Blank detection needs decoded pixels." };
    return { item, mustPass, answer: measured.blank ? "fail" as const : "pass" as const, evidence: measured.blank ? "Luminance variation is under 2, so the image is near-blank." : `Luminance standard deviation is ${measured.colour?.luminanceStdDev.toFixed(1)}.` };
  }
  if (item === "no_unwanted_text") {
    if (measured.textLike === undefined) return { item, mustPass, answer: "not_visible" as const, evidence: measured.decodeNote ?? "Text detection needs decoded pixels." };
    return measured.textLike
      ? { item, mustPass, answer: "fail" as const, evidence: "A high-contrast glyph band was measured in the top or bottom margin." }
      : { item, mustPass, answer: "pass" as const, evidence: "No high-contrast glyph band was measured in the top or bottom margin." };
  }
  if (item === "no_watermark") {
    if (measured.watermark === undefined) return { item, mustPass, answer: "not_visible" as const, evidence: measured.decodeNote ?? "Watermark detection needs decoded pixels." };
    return measured.watermark
      ? { item, mustPass, answer: "fail" as const, evidence: "A high-contrast mark was measured in a corner." }
      : { item, mustPass, answer: "pass" as const, evidence: "The corners match a flat background." };
  }
  if (item === "colour_match") {
    const scene = references?.find((reference) => /scene|lighting/i.test(reference.purpose));
    if (!scene) return { item, mustPass, answer: "not_visible" as const, evidence: "No scene-key reference image was attached." };
    const sceneColour = referenceColour(scene.bytes);
    if (!sceneColour || !measured.colour) return { item, mustPass, answer: "not_visible" as const, evidence: "Scene-key colour statistics could not be read." };
    const distance = colourDistance(
      { r: measured.colour.meanR, g: measured.colour.meanG, b: measured.colour.meanB },
      { r: sceneColour.meanR, g: sceneColour.meanG, b: sceneColour.meanB },
    );
    return distance <= 40
      ? { item, mustPass, answer: "pass" as const, evidence: `Mean colour is ${distance.toFixed(1)} RGB units from the scene-key reference.` }
      : { item, mustPass, answer: "fail" as const, evidence: `Mean colour is ${distance.toFixed(1)} RGB units from the scene-key reference.` };
  }
  return { item, mustPass, answer: "not_visible" as const, evidence: "This technical item has no deterministic check yet." };
}

const LOW_CONFIDENCE = 0.6;

/**
 * Rows recorded as notes: answered with evidence and shown, but never part of the verdict. storyboard_focus is
 * one: depth of field is set by the lens at keyframe/video time, and Nano Banana renders it only by chance.
 */
export const NOTE_ONLY_ITEMS = new Set<string>(["storyboard_focus"]);

/** A required miss is fail, never pass. not_visible is not converted into a pass. */
export function verdictFrom(all: Array<{ item?: string; mustPass: boolean; answer: "pass" | "fail" | "not_visible" | "not_applicable"; confidence?: number }>): QcVerdict {
  const answers = all.filter((answer) => !(answer.item && NOTE_ONLY_ITEMS.has(answer.item)));
  if (answers.some((answer) => answer.mustPass && answer.answer === "fail")) return "fail";
  if (answers.some((answer) => answer.mustPass && answer.answer === "not_visible")) return "fail";
  if (answers.some((answer) => answer.mustPass && answer.answer === "pass" && answer.confidence !== undefined && answer.confidence < LOW_CONFIDENCE)) return "fail";
  if (answers.some((answer) => answer.answer === "fail")) return "fix";
  return "pass";
}

/** Separate from the QC verdict. Set when a required item cannot be certified. */
export function workflowStateFrom(answers: Array<{ mustPass: boolean; answer: "pass" | "fail" | "not_visible" | "not_applicable"; confidence?: number }>): "needs_person" | "clear" {
  const unresolved = answers.some((answer) => answer.mustPass && (answer.answer === "not_visible" || (answer.answer === "pass" && answer.confidence !== undefined && answer.confidence < LOW_CONFIDENCE)));
  return unresolved ? "needs_person" : "clear";
}

/** Test inspector: a dark cluster on the right half of the upper-middle counts as the facing-camera mole. */
export function pixelMarkInspector(input: VisualInspection): VisualAnswer[] {
  let decoded: ReturnType<typeof decodePng> | undefined;
  try {
    decoded = decodePng(input.bytes);
  } catch {
    return input.items.filter((item) => item.kind !== "technical").map((item) => ({ item: item.item, answer: "not_visible" as const, evidence: "Pixels could not be decoded for visual inspection." }));
  }
  const darkRight = countDark(decoded, 0.55, 0.35, 1, 0.55);
  return input.items
    .filter((item) => item.kind !== "technical")
    .map((item) => {
      if (item.item === "mark_side") {
        return darkRight > 2
          ? { item: item.item, answer: "pass" as const, evidence: `A dark cluster sits on screen-right in the cheek band (${darkRight} pixels), matching own-left when facing camera.` }
          : { item: item.item, answer: "fail" as const, evidence: "No dark mark was found on screen-right in the cheek band." };
      }
      if (item.item === "not_blank" || item.item === "single_person" || item.item === "identity_features" || item.item === "age_appearance" || item.item === "views_present" || item.item === "identity_matches_reference" || item.item === "no_extra_person") {
        return { item: item.item, answer: "pass" as const, evidence: `Pixel inspection of the ${decoded!.width}x${decoded!.height} image found a non-blank subject and the scripted demo criteria for ${item.item}.` };
      }
      return { item: item.item, answer: "not_visible" as const, evidence: `Pixel inspection has no rule for ${item.item}.` };
    });
}

function countDark(image: ReturnType<typeof decodePng>, x0: number, y0: number, x1: number, y1: number): number {
  let count = 0;
  for (let y = Math.floor(image.height * y0); y < Math.floor(image.height * y1); y++) {
    for (let x = Math.floor(image.width * x0); x < Math.floor(image.width * x1); x++) {
      const i = (y * image.width + x) * 3;
      if (image.rgb[i]! < 70 && image.rgb[i + 1]! < 70) count += 1;
    }
  }
  return count;
}
