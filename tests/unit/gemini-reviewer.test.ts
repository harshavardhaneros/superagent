import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { patternedPng } from "../../src/image/png.ts";
import { authorizeVisionSpend, executeVisionReview, normalizeGeminiReview, PILOT_CAP_USD, prepareVisionRequest, QC_VISION_MODEL, quoteVisionReview, remainingPilotBudget } from "../../src/qc/gemini-reviewer.ts";
import type { IndependentQcPacket } from "../../src/qc/independent.ts";
const secret = "SECRET GENERATION PROMPT THAT MUST NOT LEAK";

function payload(): IndependentQcPacket {
  return {
    level: "image_asset",
    targetId: "ast_target",
    packetId: "packet-1",
    reviewer: "qc-reviewer",
    sawGenerationPrompt: false,
    semanticAvailable: false,
    semanticStatus: "unavailable",
    asset: { assetId: "ast_target", deliverableType: "expression_set", width: 64, height: 80, mimeType: "image/png", sha256: "b".repeat(64), inputsHash: "c".repeat(64), lineage: "current", revision: 1 },
    references: [],
    checklist: [{ item: "mark_side", description: "Own side.", expected: "own left", source: "card", mustPass: true, checkable: true, kind: "identity", referenceAssetIds: [] }],
    technical: [],
    images: [],
  };
}

test("the prepared reviewer quotes text understanding and refuses an unauthorized call", async () => {
  const quote = quoteVisionReview({ imageCount: 8, textTokens: 3000 });
  assert.equal(quote.model, QC_VISION_MODEL);
  assert.equal(quote.generatesImage, false);
  assert.ok(quote.usd * 3 < PILOT_CAP_USD);
  assert.equal(authorizeVisionSpend({ quoteUsd: quote.usd, spentUsd: 0, authorized: false }).allowed, false);
  assert.equal(authorizeVisionSpend({ quoteUsd: 2.01, spentUsd: 0, authorized: true }).allowed, false);
  const request = prepareVisionRequest({
    packet: payload(),
    images: [
      { role: "target", label: "neutral", assetId: "ast_target", mimeType: "image/png", bytes: patternedPng() },
      { role: "reference", label: "front", assetId: "ast_front", mimeType: "image/png", bytes: patternedPng(40, 50, 2) },
    ],
  }, secret);
  const serialized = JSON.stringify(request.body);
  assert.equal(serialized.includes(secret), false);
  assert.equal(serialized.includes("inline_data"), true);
  assert.equal(request.endpoint, "generateContent");
  let called = false;
  const blocked = await executeVisionReview({
    request,
    authorized: false,
    spentUsd: 0,
    apiKey: "not-sent",
    fetchImpl: async () => {
      called = true;
      throw new Error("fetch should not run");
    },
  });
  assert.equal(blocked.called, false);
  assert.equal(called, false);
});

test("a rate limit is not retried and a non-checklist body is not a pass", async () => {
  const request = prepareVisionRequest({
    packet: payload(),
    images: [{ role: "target", label: "neutral", assetId: "ast_target", mimeType: "image/png", bytes: patternedPng() }],
  });
  await assert.rejects(() => executeVisionReview({
    request,
    authorized: true,
    spentUsd: 0,
    apiKey: "test",
    fetchImpl: async () => new Response("busy", { status: 429 }),
  }), /not retried/);
  const rejected = await executeVisionReview({
    request,
    authorized: true,
    spentUsd: 0,
    apiKey: "test",
    fetchImpl: async () => new Response(JSON.stringify({
      candidates: [{ finishReason: "STOP", content: { parts: [{ thought: true, text: "{\"summary\":\"thinking\"}" }, { text: "not json" }] } }],
      usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20, thoughtsTokenCount: 5 },
    }), { status: 200 }),
  });
  assert.equal(rejected.called, true);
  if (!rejected.called || rejected.accepted) throw new Error("invalid body became a review");
  assert.equal(rejected.usage.promptTokenCount, 100);
  assert.match(rejected.reason, /no usable checklist/);
  const budget = remainingPilotBudget({ reservedUnpricedUsd: 0.04848, knownSpendUsd: 0 });
  assert.ok(budget.remainingUsd < PILOT_CAP_USD);
  assert.equal(budget.withinCap, true);
});

test("the saved neutral provider body is rejected and a 0 to 1 contract is accepted", () => {
  const saved = JSON.parse(readFileSync("tests/fixtures/gemini-neutral-response.json", "utf8"));
  const rejected = normalizeGeminiReview(saved);
  assert.equal(rejected.review.ok, false);
  if (!rejected.review.ok) assert.match(rejected.review.reason, /outside 0 to 1/);
  assert.equal(rejected.usage.promptTokenCount, 8518);
  const request = prepareVisionRequest({
    packet: payload(),
    images: [{ role: "target", label: "neutral", assetId: "ast_target", mimeType: "image/png", bytes: patternedPng() }],
  }, secret);
  assert.match(JSON.stringify(request.body.generationConfig.responseSchema), /"checks"/);
  const accepted = normalizeGeminiReview({
    candidates: [{ finishReason: "STOP", content: { parts: [{ thought: true, text: "ignore" }, { text: JSON.stringify({ checks: [{ item: "mark_side", answer: "pass", evidence: "The mark is screen-right and her own left.", confidence: 0.8 }] }) }] } }],
  });
  assert.equal(accepted.review.ok, true);
  const duplicate = normalizeGeminiReview({
    candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify({ checks: [
      { item: "mark_side", answer: "pass", evidence: "The mark is screen-right and her own left.", confidence: 0.8 },
      { item: "mark_side", answer: "fail", evidence: "The mark is screen-left and her own right.", confidence: 0.8 },
    ] }) }] } }],
  });
  assert.equal(duplicate.review.ok, false);
  const badAnswer = normalizeGeminiReview({
    candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify({ checks: [{ item: "mark_side", answer: "maybe", evidence: "The mark is screen-right and her own left.", confidence: 0.8 }] }) }] } }],
  });
  assert.equal(badAnswer.review.ok, false);
});

test("the saved neutral response is rejected because confidence is outside 0 to 1", () => {
  const saved = normalizeGeminiReview({
    candidates: [{
      finishReason: "STOP",
      content: { parts: [{ text: JSON.stringify([{ checks: [{ item: "mark_side", answer: "pass", confidence: 3, evidence: "Mole is visible on screen-right (own left) cheek." }] }]) }] },
    }],
    usageMetadata: { promptTokenCount: 8518, candidatesTokenCount: 812, totalTokenCount: 9330 },
  });
  assert.equal(saved.review.ok, false);
  if (!saved.review.ok) assert.match(saved.review.reason, /outside 0 to 1/);
  assert.equal(saved.usage.promptTokenCount, 8518);
});

test("mark_side evidence contract failure isolates that item and keeps other checklist answers", () => {
  const captured = normalizeGeminiReview({
    candidates: [{
      finishReason: "STOP",
      content: {
        parts: [{
          text: JSON.stringify({
            checks: [
              { item: "mark_side", answer: "pass", evidence: "Scar visible on right cheek only.", confidence: 0.9 },
              { item: "expression_mouth", answer: "pass", evidence: "Small closed-mouth smile visible on the face.", confidence: 0.9 },
            ],
          }),
        }],
      },
    }],
  });
  assert.equal(captured.review.ok, true);
  if (!captured.review.ok) return;
  const mark = captured.review.answers.find((row) => row.item === "mark_side");
  const mouth = captured.review.answers.find((row) => row.item === "expression_mouth");
  assert.equal(mark?.answer, "not_visible");
  assert.match(mark?.evidence ?? "", /Cannot establish screen-side/);
  assert.equal(mouth?.answer, "pass");
});

test("the recorded failure class normalizes aliases and rejects incomplete JSON", () => {
  const alias = normalizeGeminiReview({
    candidates: [{
      finishReason: "STOP",
      content: { parts: [{ text: JSON.stringify({ checks: [{ item: "mark_side", verdict: "pass", evidence: "The mark is screen-right and her own left.", confidence: "0.91" }] }) }] },
    }],
    usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 8 },
  });
  assert.equal(alias.review.ok, true);
  if (alias.review.ok) assert.equal(alias.review.answers[0]?.answer, "pass");
  const truncated = normalizeGeminiReview({
    candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [{ text: "{\"checks\":[{\"item\":\"mark_side\",\"answer\":\"pass\"" }] } }],
  });
  assert.equal(truncated.review.ok, false);
  const missingEvidence = normalizeGeminiReview({
    candidates: [{ finishReason: "STOP", content: { parts: [{ text: "{\"checks\":[{\"item\":\"mark_side\",\"answer\":\"pass\",\"evidence\":\"short\"}]}" }] } }],
  });
  assert.equal(missingEvidence.review.ok, false);
  if (!missingEvidence.review.ok) assert.match(missingEvidence.review.reason, /evidence|schema|unsupported/);
});
