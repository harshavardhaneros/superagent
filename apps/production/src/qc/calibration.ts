import { encodeRgbPng } from "../image/png.ts";
import { builtPromptSchema } from "../schemas.ts";
import { localVisualInspector } from "./local-visual.ts";
import { measureImage, reviewImage } from "./review.ts";

export interface CalibrationCase {
  category: string;
  scored: boolean;
  expected: "fail" | "pass" | "unscored";
  actual: "fail" | "pass" | "not_visible" | "unscored";
  detected: boolean | null;
  falseFailure: boolean | null;
  note: string;
}

export interface CalibrationReport {
  layer: "deterministic-pixel";
  semanticImagesInspected: 0;
  semanticTargetMet: false;
  cases: CalibrationCase[];
  truePositives: number;
  falseNegatives: number;
  falsePositives: number;
  trueNegatives: number;
  detectionRate: number | null;
  falseFailureRate: number | null;
  unscored: string[];
}

function portrait(options: {
  skin?: [number, number, number];
  mole?: "right" | "left" | "none";
  hairBias?: number;
  eyeDrop?: number;
  people?: 1 | 2;
  text?: boolean;
  watermark?: boolean;
  fill?: [number, number, number];
} = {}): Buffer {
  const width = 90;
  const height = 120;
  const skin = options.skin ?? [150, 104, 78];
  return encodeRgbPng(width, height, (x, y) => {
    if (options.fill) return options.fill;
    if (options.text && y < 6) return x % 4 < 2 ? [0, 0, 0] : [255, 255, 255];
    if (options.watermark && x > width - 10 && y > height - 10) return (x + y) % 2 ? [0, 0, 0] : [240, 240, 240];
    const faces = options.people === 2 ? [0.78, 0.22] : [0.5];
    for (const center of faces) {
      const cx = width * center;
      const cy = height * 0.42;
      const dx = (x - cx) / (width * 0.16);
      const dy = (y - cy) / (height * 0.2);
      const bias = (options.hairBias ?? 0) * width * 0.08;
      if (y < cy - 4 && y > height * 0.08 && Math.abs(x - (cx + bias)) < width * 0.2) return [16, 14, 18];
      if (dx * dx + dy * dy < 1) {
        const mole = options.mole ?? "right";
        const moleX = mole === "right" ? cx + width * 0.07 : cx - width * 0.07;
        if (mole !== "none" && Math.abs(x - moleX) <= 1 && Math.abs(y - (cy + height * 0.05)) <= 1) return [36, 24, 18];
        const eyeY = cy - height * 0.04 + (options.eyeDrop ?? 0) * 10;
        if (Math.abs(x - (cx - width * 0.05)) < 2 && Math.abs(y - eyeY) < 2) return [40, 28, 18];
        if (Math.abs(x - (cx + width * 0.05)) < 2 && Math.abs(y - eyeY) < 2) return [40, 28, 18];
        return skin;
      }
    }
    return [214, 214, 210];
  });
}

function answerFor(bytes: Buffer, label: string, item: string, references: Array<{ assetId: string; bytes: Buffer; purpose: string }> = []): "pass" | "fail" | "not_visible" {
  const prompt = builtPromptSchema.parse({
    recipeId: "expression_set",
    recipeVersion: "1.2.0",
    text: "Checklist only. This text is not sent to the vision reviewer and is not a generation request.",
    aspectRatio: "3:4",
    imageSize: "1K",
    references: references.map((reference, index) => ({ index: index + 1, assetId: reference.assetId, role: "character_identity" as const, purpose: reference.purpose })),
    mustChange: ["Show the named expression."],
    mustRemain: ["The approved character sheet."],
    qcItems: [{ item, mustPass: true, kind: item === "colour_match" || item.startsWith("no_") || item === "image_readable" ? "technical" as const : "identity" as const }],
  });
  const measured = measureImage(bytes, "image/png");
  const visual = localVisualInspector({ image: measured, bytes, references, items: prompt.qcItems });
  const report = reviewImage({ assetId: "ast_calibration", measured, prompt, visual, references });
  const answer = report.answers.find((entry) => entry.item === item)?.answer ?? "not_visible";
  return answer === "not_applicable" ? "not_visible" : answer;
}

/** Scores the pixel layer on seeded drawings. This is not a semantic vision evaluation. */
export function runDeterministicCalibration(): CalibrationReport {
  const frontBytes = portrait();
  const front = [{ assetId: "ast_front", bytes: frontBytes, purpose: "the approved front view on the character sheet" }];
  const cool = portrait({ fill: [40, 70, 160] });
  const warm = portrait({ fill: [210, 120, 40] });
  const rows: Array<{ category: string; scored: boolean; expected: CalibrationCase["expected"]; actual: CalibrationCase["actual"]; note: string }> = [
    { category: "correct_identity", scored: true, expected: "pass", actual: answerFor(frontBytes, "neutral", "identity_matches_reference", front), note: "Same drawing compared with itself." },
    { category: "correct_mark", scored: true, expected: "pass", actual: answerFor(frontBytes, "neutral", "mark_side", front), note: "Own-left mark is on screen-right." },
    { category: "mirrored_mole", scored: true, expected: "fail", actual: answerFor(portrait({ mole: "left" }), "neutral", "mark_side", front), note: "Dark mark painted on screen-left." },
    { category: "missing_mole", scored: true, expected: "fail", actual: answerFor(portrait({ mole: "none" }), "neutral", "mark_side", front), note: "No dark cheek mark painted." },
    { category: "hairstyle_drift", scored: true, expected: "fail", actual: answerFor(portrait({ hairBias: 1 }), "neutral", "hair_style", front), note: "Hair mass shifted to one side." },
    { category: "incorrect_expression", scored: true, expected: "fail", actual: answerFor(frontBytes, "just noticed", "expression_noticing", front), note: "Unchanged face judged as just noticed." },
    { category: "incorrect_eyeline", scored: true, expected: "fail", actual: answerFor(frontBytes, "looking down", "expression_looking_down", front), note: "Level gaze judged as looking down." },
    { category: "extra_person", scored: true, expected: "fail", actual: answerFor(portrait({ people: 2 }), "neutral", "person_count", front), note: "Two painted faces." },
    { category: "unwanted_text", scored: true, expected: "fail", actual: answerFor(portrait({ text: true }), "neutral", "no_unwanted_text", front), note: "High-contrast margin glyphs." },
    { category: "watermark", scored: true, expected: "fail", actual: answerFor(portrait({ watermark: true }), "neutral", "no_watermark", front), note: "High-contrast corner mark." },
    { category: "incorrect_palette", scored: true, expected: "fail", actual: answerFor(warm, "neutral", "colour_match", [{ assetId: "ast_scene", bytes: cool, purpose: "the scene lighting key" }]), note: "Warm frame against a cool scene key." },
    { category: "wrong_costume", scored: false, expected: "unscored", actual: "unscored", note: "No costume fixture and no costume check. Not counted." },
    { category: "age_appearance", scored: false, expected: "unscored", actual: "unscored", note: "No age-distinct fixture. The pixel layer cannot judge age. Not counted." },
  ];
  const cases: CalibrationCase[] = rows.map((row) => {
    if (!row.scored) return { ...row, detected: null, falseFailure: null };
    const detected = row.expected === "fail" ? row.actual === "fail" : null;
    const falseFailure = row.expected === "pass" ? row.actual === "fail" : null;
    return { ...row, detected, falseFailure };
  });
  const flaws = cases.filter((item) => item.expected === "fail");
  const goods = cases.filter((item) => item.expected === "pass");
  const truePositives = flaws.filter((item) => item.detected).length;
  const falseNegatives = flaws.length - truePositives;
  const falsePositives = goods.filter((item) => item.falseFailure).length;
  const trueNegatives = goods.length - falsePositives;
  return {
    layer: "deterministic-pixel",
    semanticImagesInspected: 0,
    semanticTargetMet: false,
    cases,
    truePositives,
    falseNegatives,
    falsePositives,
    trueNegatives,
    detectionRate: flaws.length ? truePositives / flaws.length : null,
    falseFailureRate: goods.length ? falsePositives / goods.length : null,
    unscored: cases.filter((item) => !item.scored).map((item) => item.category),
  };
}

export const SEEDED_FLAW_CATEGORIES = ["mirrored_mark", "wrong_costume", "older_child", "extra_person", "unwanted_text"] as const;

/**
 * Scores only answers returned by an image-capable reviewer.
 * The pixel-layer calibration is not accepted as this score.
 */
export function scoreSeededReview(input: {
  reviewerExecuted: boolean;
  model: string | null;
  cases: Array<{ category: string; kind: "seeded" | "clean"; answer?: "pass" | "fail" | "not_visible" }>;
}): {
  reviewerExecuted: boolean;
  model: string | null;
  seeded: number;
  detected: number;
  missed: number;
  detectionRate: number | null;
  clean: number;
  falseFailures: number;
  falseFailureRate: number | null;
  targetMet: false | boolean;
  blocker?: string;
} {
  if (!input.reviewerExecuted || input.cases.some((item) => !item.answer)) {
    return {
      reviewerExecuted: false,
      model: null,
      seeded: 0,
      detected: 0,
      missed: 0,
      detectionRate: null,
      clean: 0,
      falseFailures: 0,
      falseFailureRate: null,
      targetMet: false,
      blocker: "No image-capable reviewer executed, so seeded-flaw detection and false-failure rates were not calculated.",
    };
  }
  const seeded = input.cases.filter((item) => item.kind === "seeded");
  const clean = input.cases.filter((item) => item.kind === "clean");
  const detected = seeded.filter((item) => item.answer === "fail").length;
  const falseFailures = clean.filter((item) => item.answer === "fail").length;
  const detectionRate = seeded.length ? detected / seeded.length : null;
  const falseFailureRate = clean.length ? falseFailures / clean.length : null;
  return {
    reviewerExecuted: true,
    model: input.model,
    seeded: seeded.length,
    detected,
    missed: seeded.length - detected,
    detectionRate,
    clean: clean.length,
    falseFailures,
    falseFailureRate,
    targetMet: detectionRate !== null && falseFailureRate !== null && detectionRate >= 0.85 && falseFailureRate <= 0.15,
  };
}
