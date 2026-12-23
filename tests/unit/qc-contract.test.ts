import assert from "node:assert/strict";
import test from "node:test";
import { encodeRgbPng } from "../../src/image/png.ts";
import { runDeterministicCalibration } from "../../src/qc/calibration.ts";
import { getQcPacket, serializeReviewerRequest, submitQcVerdict } from "../../src/qc/packet.ts";
import { nextRepairStep } from "../../src/qc/repair.ts";
import { unavailableSemanticInspector } from "../../src/qc/semantic.ts";
import { measureImage, reviewImage, verdictFrom } from "../../src/qc/review.ts";
import { probeOllamaVision } from "../../src/qc/semantic.ts";
import { parseVisionReview, VisionReviewError } from "../../src/qc/vision.ts";
import { builtPromptSchema } from "../../src/schemas.ts";

const secret = "UNIQUE_GENERATION_PROMPT_do_not_send_this_sentence_to_the_reviewer";
const png = encodeRgbPng(12, 16, () => [140, 100, 80]);

function packet() {
  return getQcPacket({
    checklist: [{ item: "identity_matches_reference", mustPass: true, kind: "identity", criterion: "Same person as the approved front view." }],
    images: [{ label: "generated-neutral", mimeType: "image/png", bytes: png }],
    technicalResults: [{ item: "image_readable", answer: "pass", evidence: "Readable image." }],
    targetCriteria: ["Relaxed, natural face without a strong emotion."],
  });
}

test("the complete reviewer request does not contain the generation prompt", () => {
  const request = packet();
  const body = serializeReviewerRequest(request);
  assert.equal(body.includes(secret), false);
  assert.equal(request.packet.sawGenerationPrompt, false);
  assert.ok(request.images.some((image) => image.label === "SCREEN-LEFT"));
  assert.ok(request.images.some((image) => image.label === "SCREEN-RIGHT"));
  assert.throws(() => getQcPacket({
    checklist: [{ item: "identity_matches_reference", mustPass: true, kind: "identity" }],
    images: [{ label: "generated-neutral", mimeType: "image/png", bytes: png }],
    technicalResults: [],
    targetCriteria: [],
    generationPrompt: secret,
  }), VisionReviewError);
  assert.throws(() => getQcPacket({
    checklist: [{ item: "identity_matches_reference", mustPass: true, kind: "identity" }],
    images: [{ label: "generated-neutral", mimeType: "image/png", bytes: png }],
    technicalResults: [],
    targetCriteria: [],
    extra: { metadata: { prompt: secret } },
  }), VisionReviewError);
});

test("an unavailable semantic reviewer cannot pass, and a malformed body is rejected", () => {
  const prompt = builtPromptSchema.parse({
    recipeId: "expression_set",
    recipeVersion: "1.2.0",
    text: "Checklist only. This text is not sent to the vision reviewer and is not a generation request.",
    aspectRatio: "3:4",
    imageSize: "1K",
    references: [],
    mustChange: ["Show the named expression."],
    mustRemain: ["The approved character sheet."],
    qcItems: [{ item: "identity_matches_reference", mustPass: true, kind: "identity" }],
  });
  const measured = measureImage(png, "image/png");
  const visual = unavailableSemanticInspector({ image: measured, bytes: png, references: [], items: prompt.qcItems });
  const report = reviewImage({ assetId: "ast_test", measured, prompt, visual });
  assert.equal(report.verdict, "fail");
  assert.equal(report.workflowState, "needs_person");
  assert.equal(report.answers[0]?.answer, "not_visible");
  assert.throws(() => parseVisionReview({ checks: [{ item: "identity_matches_reference", answer: "pass" }] }), VisionReviewError);
  assert.throws(() => submitQcVerdict({
    assetId: "ast_test",
    checklist: [{ item: "identity_matches_reference", mustPass: true }, { item: "mark_side", mustPass: true }],
    answers: [{ item: "identity_matches_reference", answer: "pass", evidence: "Same face as the front view.", confidence: 0.9 }],
  }), /mark_side/);
});

test("low confidence and not_visible cannot become pass", () => {
  assert.equal(verdictFrom([{ mustPass: true, answer: "pass", confidence: 0.4 }]), "fail");
  assert.equal(verdictFrom([{ mustPass: true, answer: "not_visible", confidence: 0 }]), "fail");
  const submitted = submitQcVerdict({
    assetId: "ast_test",
    checklist: [{ item: "identity_matches_reference", mustPass: true }],
    answers: [{ item: "identity_matches_reference", answer: "pass", evidence: "Same face as the approved front.", confidence: 0.4 }],
  });
  assert.equal(submitted.report.verdict, "fail");
  assert.equal(submitted.approvalWritten, false);
});

test("a text-only local model is not asked to review images", async () => {
  let chatPosts = 0;
  const result = await probeOllamaVision(async (url) => {
    if (String(url).includes("/api/chat")) chatPosts += 1;
    return new Response(JSON.stringify({ models: [{ name: "qwen3:8b", capabilities: ["completion", "tools"] }] }), { status: 200 });
  });
  assert.equal(result.available, false);
  assert.equal(result.inspectedImages, false);
  assert.equal(chatPosts, 0);
  assert.match(result.reason, /qwen3:8b/);
});

test("the repair ladder does not call a provider for a lost response or an exhausted cap", () => {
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
  const exhausted = nextRepairStep({
    verdict: "fail",
    completedAttempts: 4,
    maxAttempts: 4,
    sameRequestRepeated: true,
    promptRevised: true,
    editConfigured: false,
    alternativeModelConfigured: false,
    responseLost: false,
  });
  assert.equal(exhausted.action, "needs_person");
  assert.equal(exhausted.callProvider, false);
});

test("deterministic calibration is scored separately from semantic vision", () => {
  const report = runDeterministicCalibration();
  assert.equal(report.semanticImagesInspected, 0);
  assert.equal(report.semanticTargetMet, false);
  assert.deepEqual(report.unscored.sort(), ["age_appearance", "wrong_costume"]);
  assert.equal(report.falseNegatives, 0);
  assert.equal(report.falsePositives, 0);
  assert.ok((report.detectionRate ?? 0) >= 0.85);
  assert.ok((report.falseFailureRate ?? 1) <= 0.15);
});
