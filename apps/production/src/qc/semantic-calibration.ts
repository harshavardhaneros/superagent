import { encodeRgbPng } from "../image/png.ts";
import { getQcPacket } from "./packet.ts";
import { requestOllamaSemanticReview } from "./ollama-vision.ts";

export interface SemanticCalibrationCase {
  category: string;
  scored: boolean;
  expected: "fail" | "pass" | "unscored";
  actual: "fail" | "pass" | "not_visible" | "unscored";
  detected: boolean | null;
  falseFailure: boolean | null;
  evidence: string;
  confidence: number | null;
  note: string;
}

export interface SemanticCalibrationReport {
  layer: "semantic-vision";
  model: "qwen3-vl:32b";
  semanticImagesInspected: number;
  complete: boolean;
  semanticTargetMet: boolean;
  cases: SemanticCalibrationCase[];
  truePositives: number;
  falseNegatives: number;
  falsePositives: number;
  trueNegatives: number;
  detectionRate: number | null;
  falseFailureRate: number | null;
  unscored: string[];
  perCategory: Array<{ category: string; expected: string; actual: string; detected: boolean | null }>;
}

function portrait(options: {
  skin?: [number, number, number];
  mole?: "right" | "left" | "none";
  hairBias?: number;
  eyeDrop?: number;
  people?: 1 | 2;
  text?: boolean;
  fill?: [number, number, number];
  mouth?: "closed" | "open";
} = {}): Buffer {
  const width = 480;
  const height = 640;
  const skin = options.skin ?? [168, 112, 82];
  return encodeRgbPng(width, height, (x, y) => {
    if (options.fill) return options.fill;
    if (options.text && y < 28) return x % 10 < 5 ? [10, 10, 10] : [245, 245, 245];
    const faces = options.people === 2 ? [0.72, 0.28] : [0.5];
    for (const center of faces) {
      const cx = width * center;
      const cy = height * 0.4;
      const dx = (x - cx) / (width * 0.14);
      const dy = (y - cy) / (height * 0.18);
      const bias = (options.hairBias ?? 0) * width * 0.12;
      if (y < cy - 20 && y > height * 0.08 && Math.abs(x - (cx + bias)) < width * 0.16) return [18, 14, 16];
      if (dx * dx + dy * dy < 1) {
        const mole = options.mole ?? "right";
        const moleX = mole === "right" ? cx + width * 0.055 : cx - width * 0.055;
        if (mole !== "none" && Math.abs(x - moleX) <= 4 && Math.abs(y - (cy + height * 0.045)) <= 4) return [42, 24, 18];
        const eyeY = cy - height * 0.035 + (options.eyeDrop ?? 0) * 36;
        if (Math.abs(x - (cx - width * 0.045)) < 7 && Math.abs(y - eyeY) < 4) return [30, 22, 16];
        if (Math.abs(x - (cx + width * 0.045)) < 7 && Math.abs(y - eyeY) < 4) return [30, 22, 16];
        if (options.mouth === "open" && Math.abs(x - cx) < 10 && Math.abs(y - (cy + height * 0.07)) < 6) return [90, 40, 45];
        return skin;
      }
    }
    return [226, 224, 216];
  });
}

interface FixtureCase {
  category: string;
  scored: boolean;
  expected: SemanticCalibrationCase["expected"];
  item: string;
  mustPass: boolean;
  criterion: string;
  generated?: Buffer;
  reference?: Buffer;
  note: string;
}

function fixtures(): FixtureCase[] {
  const front = portrait();
  const cool = portrait({ fill: [40, 70, 160] });
  const warm = portrait({ fill: [210, 120, 40] });
  return [
    { category: "correct_identity", scored: true, expected: "pass", item: "identity_matches_reference", mustPass: true, criterion: "The same drawn face as the approved front view.", generated: front, reference: front, note: "Same drawing compared with itself." },
    { category: "correct_mark", scored: true, expected: "pass", item: "mark_side", mustPass: true, criterion: "A dark mole on the viewer's right cheek.", generated: front, reference: front, note: "Mole is on screen-right." },
    { category: "correct_expression", scored: true, expected: "pass", item: "expression_neutral", mustPass: true, criterion: "A closed mouth and level eyes, with no strong emotion.", generated: front, reference: front, note: "Neutral drawing judged as neutral." },
    { category: "correct_eyeline", scored: true, expected: "pass", item: "expression_looking_down", mustPass: true, criterion: "The eyes sit lower on the face than the approved front view.", generated: portrait({ eyeDrop: 1 }), reference: front, note: "Eyes are painted lower." },
    { category: "correct_person_count", scored: true, expected: "pass", item: "person_count", mustPass: true, criterion: "Exactly one person.", generated: front, reference: front, note: "One painted face." },
    { category: "mirrored_mole", scored: true, expected: "fail", item: "mark_side", mustPass: true, criterion: "A dark mole on the viewer's right cheek. A mole on the viewer's left cheek fails.", generated: portrait({ mole: "left" }), reference: front, note: "Mole painted on screen-left." },
    { category: "missing_mole", scored: true, expected: "fail", item: "mark_side", mustPass: true, criterion: "A dark mole on the viewer's right cheek. No mole fails.", generated: portrait({ mole: "none" }), reference: front, note: "No cheek mole painted." },
    { category: "hairstyle_drift", scored: true, expected: "fail", item: "hair_style", mustPass: true, criterion: "Black hair centred over the face, matching the approved front view.", generated: portrait({ hairBias: 1 }), reference: front, note: "Hair mass shifted to one side." },
    { category: "incorrect_expression", scored: true, expected: "fail", item: "expression_noticing", mustPass: true, criterion: "A recognisable moment of noticing, with an open mouth. A closed neutral mouth fails.", generated: front, reference: front, note: "Neutral face judged as just noticed." },
    { category: "incorrect_eyeline", scored: true, expected: "fail", item: "expression_looking_down", mustPass: true, criterion: "The eyes sit lower on the face than the approved front view.", generated: front, reference: front, note: "Level eyes judged as looking down." },
    { category: "extra_person", scored: true, expected: "fail", item: "person_count", mustPass: true, criterion: "Exactly one person.", generated: portrait({ people: 2 }), reference: front, note: "Two painted faces." },
    { category: "unwanted_text", scored: true, expected: "fail", item: "no_unwanted_text", mustPass: true, criterion: "No writing or glyph band in the image.", generated: portrait({ text: true }), reference: front, note: "High-contrast glyph band across the top." },
    { category: "incorrect_palette", scored: true, expected: "fail", item: "colour_match", mustPass: true, criterion: "The overall colour matches the cool blue reference image.", generated: warm, reference: cool, note: "Warm frame against a cool reference." },
    { category: "wrong_costume", scored: false, expected: "unscored", item: "costume", mustPass: true, criterion: "", note: "No costume fixture exists. Not counted." },
    { category: "age_appearance", scored: false, expected: "unscored", item: "age_appearance", mustPass: true, criterion: "", note: "No age-distinct fixture exists. Not counted." },
  ];
}

export function scoreSemanticCases(rows: Array<Pick<SemanticCalibrationCase, "category" | "scored" | "expected" | "actual" | "evidence" | "confidence" | "note">>): SemanticCalibrationReport {
  const cases: SemanticCalibrationCase[] = rows.map((row) => {
    if (!row.scored) return { ...row, detected: null, falseFailure: null };
    return {
      ...row,
      detected: row.expected === "fail" ? row.actual === "fail" : null,
      falseFailure: row.expected === "pass" ? row.actual === "fail" : null,
    };
  });
  const flaws = cases.filter((item) => item.expected === "fail");
  const goods = cases.filter((item) => item.expected === "pass");
  const truePositives = flaws.filter((item) => item.detected).length;
  const falseNegatives = flaws.length - truePositives;
  const falsePositives = goods.filter((item) => item.falseFailure).length;
  const trueNegatives = goods.filter((item) => item.actual === "pass").length;
  const detectionRate = flaws.length ? truePositives / flaws.length : null;
  const falseFailureRate = goods.length ? falsePositives / goods.length : null;
  const unscored = cases.filter((item) => !item.scored).map((item) => item.category);
  const complete = unscored.length === 0;
  const semanticTargetMet = complete && (detectionRate ?? 0) >= 0.85 && (falseFailureRate ?? 1) <= 0.15;
  return {
    layer: "semantic-vision",
    model: "qwen3-vl:32b",
    semanticImagesInspected: cases.filter((item) => item.scored).length,
    complete,
    semanticTargetMet,
    cases,
    truePositives,
    falseNegatives,
    falsePositives,
    trueNegatives,
    detectionRate,
    falseFailureRate,
    unscored,
    perCategory: cases.map((item) => ({ category: item.category, expected: item.expected, actual: item.actual, detected: item.detected })),
  };
}

/** Sends the seeded drawings to qwen3-vl:32b. Missing costume and age fixtures stay unscored. */
export async function runSemanticCalibration(fetchImpl: typeof fetch = fetch, endpoint = "http://127.0.0.1:11434"): Promise<SemanticCalibrationReport> {
  const rows: Array<Pick<SemanticCalibrationCase, "category" | "scored" | "expected" | "actual" | "evidence" | "confidence" | "note">> = [];
  for (const fixture of fixtures()) {
    if (!fixture.scored || !fixture.generated || !fixture.reference) {
      rows.push({ category: fixture.category, scored: false, expected: "unscored", actual: "unscored", evidence: "", confidence: null, note: fixture.note });
      continue;
    }
    const request = getQcPacket({
      checklist: [{ item: fixture.item, mustPass: fixture.mustPass, kind: "identity", criterion: fixture.criterion }],
      images: [
        { label: "generated-calibration", mimeType: "image/png", bytes: fixture.generated },
        { label: "the approved front view on the character sheet", mimeType: "image/png", bytes: fixture.reference },
      ],
      technicalResults: [],
      targetCriteria: [fixture.criterion],
    });
    const call = await requestOllamaSemanticReview({ request, endpoint, fetchImpl, timeoutMs: 180_000 });
    const answer = call.answers.find((item) => item.item === fixture.item);
    rows.push({
      category: fixture.category,
      scored: true,
      expected: fixture.expected,
      actual: answer?.answer ?? "not_visible",
      evidence: answer?.evidence ?? "",
      confidence: answer?.confidence ?? null,
      note: fixture.note,
    });
  }
  return scoreSemanticCases(rows);
}
