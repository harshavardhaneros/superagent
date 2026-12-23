import assert from "node:assert/strict";
import test from "node:test";
import { encodeRgbPng } from "../../src/image/png.ts";
import { expressionQcItems } from "../../src/prompts/recipes.ts";
import { localVisualInspector } from "../../src/qc/local-visual.ts";
import { nextRepairStep } from "../../src/qc/repair.ts";
import { measureImage, reviewImage, verdictFrom, type VisualInspection } from "../../src/qc/review.ts";
import { buildQcPacket, parseVisionReview, requestVisionReview, VisionReviewError } from "../../src/qc/vision.ts";
import { builtPromptSchema } from "../../src/schemas.ts";

function portrait(options: {
  skin?: [number, number, number];
  mole?: "right" | "left" | "none";
  hairBias?: number;
  eyeDrop?: number;
  eyeOpen?: number;
  mouthOpen?: boolean;
  people?: 1 | 2;
  text?: boolean;
  watermark?: boolean;
}): Buffer {
  const width = 90;
  const height = 120;
  const skin = options.skin ?? [150, 104, 78];
  return encodeRgbPng(width, height, (x, y) => {
    if (options.text && y < 6) return x % 4 < 2 ? [0, 0, 0] : [255, 255, 255];
    if (options.watermark && x > width - 10 && y > height - 10) return (x + y) % 2 ? [0, 0, 0] : [240, 240, 240];
    const faces = options.people === 2 ? [0.78, 0.22] : [0.5];
    for (const center of faces) {
      const cx = width * center;
      const cy = height * 0.42;
      const dx = (x - cx) / (width * 0.16);
      const dy = (y - cy) / (height * 0.2);
      const bias = (options.hairBias ?? 0) * width * 0.08;
      const hair = y < cy - 4 && y > height * 0.08 && Math.abs(x - (cx + bias)) < width * 0.2;
      if (hair) return [16, 14, 18];
      if (dx * dx + dy * dy < 1) {
        const eyeY = cy - height * 0.04 + (options.eyeDrop ?? 0) * 10;
        const eyeSpread = width * 0.05;
        const eyeRadius = 2 + (options.eyeOpen ?? 0) * 3;
        if ((Math.abs(x - (cx - eyeSpread)) < eyeRadius && Math.abs(y - eyeY) < eyeRadius) || (Math.abs(x - (cx + eyeSpread)) < eyeRadius && Math.abs(y - eyeY) < eyeRadius)) {
          return [40, 28, 18];
        }
        if (options.mouthOpen && Math.abs(x - cx) < 4 && Math.abs(y - (cy + height * 0.08)) < 2) return [30, 20, 18];
        const mole = options.mole ?? "right";
        const moleX = mole === "right" ? cx + width * 0.07 : cx - width * 0.07;
        if (mole !== "none" && Math.abs(x - moleX) <= 1 && Math.abs(y - (cy + height * 0.05)) <= 1) return [36, 24, 18];
        return skin;
      }
    }
    return [214, 214, 210];
  });
}

function checklist(label: string) {
  return expressionQcItems(label);
}

function inspect(bytes: Buffer, label: string, references: Array<{ assetId: string; bytes: Buffer; purpose: string }> = []): ReturnType<typeof reviewImage> {
  const prompt = builtPromptSchema.parse({
    recipeId: "expression_set",
    recipeVersion: "1.2.0",
    text: "Checklist only. This text is not sent to the vision reviewer and is not a generation request.",
    aspectRatio: "3:4",
    imageSize: "1K",
    references: references.map((reference, index) => ({ index: index + 1, assetId: reference.assetId, role: "character_identity" as const, purpose: reference.purpose })),
    mustChange: ["Show the named expression."],
    mustRemain: ["The approved character sheet."],
    qcItems: checklist(label),
  });
  const measured = measureImage(bytes, "image/png");
  const input: VisualInspection = { image: measured, bytes, references, items: prompt.qcItems };
  return reviewImage({ assetId: "ast_test", measured, prompt, visual: localVisualInspector(input), references });
}

const front = { assetId: "ast_front", bytes: portrait({}), purpose: "the approved front view on the character sheet" };

test("a matching portrait passes identity against the approved front", () => {
  const report = inspect(portrait({}), "neutral", [front]);
  const identity = report.answers.find((item) => item.item === "identity_matches_reference");
  const mole = report.answers.find((item) => item.item === "mark_side");
  assert.equal(identity?.answer, "pass");
  assert.equal(mole?.answer, "pass");
  assert.equal(report.sawGenerationPrompt, false);
});

test("a different face fails identity", () => {
  const report = inspect(portrait({ skin: [40, 90, 160], mole: "none" }), "neutral", [front]);
  assert.equal(report.answers.find((item) => item.item === "skin_tone")?.answer, "fail");
});

test("a mirrored mole fails the own-side mark", () => {
  const report = inspect(portrait({ mole: "left" }), "neutral", [front]);
  assert.equal(report.answers.find((item) => item.item === "mark_side")?.answer, "fail");
  assert.match(report.answers.find((item) => item.item === "mark_side")?.evidence ?? "", /screen-left/);
});

test("a missing mole fails the own-side mark", () => {
  const report = inspect(portrait({ mole: "none" }), "neutral", [front]);
  assert.equal(report.answers.find((item) => item.item === "mark_side")?.answer, "fail");
});

test("hairstyle drift fails the hair check", () => {
  const report = inspect(portrait({ hairBias: 1 }), "neutral", [front]);
  assert.equal(report.answers.find((item) => item.item === "hair_style")?.answer, "fail");
});

test("an unchanged face fails the just-noticed expression", () => {
  const report = inspect(portrait({}), "just noticed", [front]);
  assert.equal(report.answers.find((item) => item.item === "expression_noticing")?.answer, "fail");
});

test("a level gaze fails looking down", () => {
  const report = inspect(portrait({}), "looking down", [front]);
  assert.equal(report.answers.find((item) => item.item === "expression_looking_down")?.answer, "fail");
  assert.equal(report.answers.find((item) => item.item === "head_direction")?.answer, "fail");
});

test("a second person fails the person count", () => {
  const report = inspect(portrait({ people: 2 }), "neutral", [front]);
  assert.equal(report.answers.find((item) => item.item === "person_count")?.answer, "fail");
});

test("margin glyphs fail the text check and a corner mark fails the watermark check", () => {
  const text = measureImage(portrait({ text: true }), "image/png");
  const mark = measureImage(portrait({ watermark: true }), "image/png");
  assert.equal(text.textLike, true);
  assert.equal(mark.watermark, true);
  const report = inspect(portrait({ text: true }), "neutral", [front]);
  assert.equal(report.answers.find((item) => item.item === "no_unwanted_text")?.answer, "fail");
});

test("missing references leave identity comparison not_visible and the verdict needs a person", () => {
  const report = inspect(portrait({}), "neutral", []);
  assert.equal(report.answers.find((item) => item.item === "identity_matches_reference")?.answer, "not_visible");
  assert.equal(report.verdict, "fail");
  assert.equal(report.workflowState, "needs_person");
});

test("the vision reviewer is not called in local mode", async () => {
  let called = 0;
  const packet = buildQcPacket({ checklist: [{ item: "mark_side", mustPass: true }], images: [{ label: "generated", mimeType: "image/png", bytes: portrait({}) }] });
  const result = await requestVisionReview({
    mode: "local",
    model: "gemini-2.5-flash",
    allowPaid: true,
    confirmPaid: true,
    packet,
    images: [{ label: "generated", mimeType: "image/png", bytes: portrait({}) }],
    fetchImpl: async () => {
      called += 1;
      return new Response("{}", { status: 200 });
    },
  });
  assert.equal(called, 0);
  assert.equal(result.paid, false);
  assert.equal(result.available, false);
});

test("a generation prompt is rejected and a malformed vision body is rejected", () => {
  assert.throws(() => buildQcPacket({ checklist: [{ item: "mark_side", mustPass: true }], images: [{ label: "generated", mimeType: "image/png", bytes: portrait({}) }], generationPrompt: "draw Mira" }), VisionReviewError);
  assert.throws(() => parseVisionReview({ checks: [{ item: "mark_side", answer: "maybe" }] }), VisionReviewError);
});

test("low confidence on a required pass becomes needs_person and is not converted to pass", () => {
  assert.equal(verdictFrom([{ mustPass: true, answer: "pass", confidence: 0.4 }]), "fail");
  assert.equal(verdictFrom([{ mustPass: true, answer: "not_visible" }]), "fail");
  assert.equal(verdictFrom([{ mustPass: true, answer: "pass", confidence: 0.9 }]), "pass");
});

test("the repair ladder stops at the attempt limit and does not retry a lost response", () => {
  const exhausted = nextRepairStep({
    verdict: "fail",
    completedAttempts: 4,
    maxAttempts: 4,
    sameRequestRepeated: true,
    promptRevised: true,
    editConfigured: true,
    alternativeModelConfigured: true,
    responseLost: false,
  });
  assert.equal(exhausted.action, "needs_person");
  assert.equal(exhausted.callProvider, false);
  const lost = nextRepairStep({
    verdict: "fail",
    completedAttempts: 1,
    maxAttempts: 4,
    sameRequestRepeated: false,
    promptRevised: false,
    editConfigured: false,
    alternativeModelConfigured: false,
    responseLost: true,
  });
  assert.equal(lost.callProvider, false);
  const repeat = nextRepairStep({
    verdict: "fail",
    completedAttempts: 1,
    maxAttempts: 4,
    sameRequestRepeated: false,
    promptRevised: false,
    editConfigured: false,
    alternativeModelConfigured: false,
    responseLost: false,
    targetedRegenOnly: false,
  });
  assert.equal(repeat.action, "repeat_same_request");
  assert.equal(repeat.callProvider, true);
  const targeted = nextRepairStep({
    verdict: "fail",
    completedAttempts: 1,
    maxAttempts: 3,
    sameRequestRepeated: false,
    promptRevised: false,
    editConfigured: false,
    alternativeModelConfigured: false,
    responseLost: false,
    targetedRegenOnly: true,
  });
  assert.equal(targeted.action, "revise_prompt_or_references");
});
