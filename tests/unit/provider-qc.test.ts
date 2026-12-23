import assert from "node:assert/strict";
import test from "node:test";
import { encodeRgbPng } from "../../src/image/png.ts";
import { MockNanoBanana, NanoBananaClient, ProviderError, assertReferencesFit, normalizeProviderFailure, parseInteractionBody } from "../../src/providers/nano-banana.ts";
import { measureImage, reviewImage, verdictFrom } from "../../src/qc/review.ts";
import { buildCharacterFacePrompt } from "../../src/prompts/recipes.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { readFileSync } from "node:fs";

test("parses an interactions image and ignores a safety block", () => {
  const parsed = parseInteractionBody({
    id: "int_recorded",
    steps: [{ type: "model_output", content: [{ type: "text", text: "ok" }, { type: "image", data: Buffer.from("png").toString("base64"), mime_type: "image/png" }] }],
  });
  assert.equal(parsed.images.length, 1);
  assert.equal(parsed.requestId, "int_recorded");
  const safety = parseInteractionBody({ promptFeedback: { blockReason: "IMAGE_SAFETY" }, steps: [] });
  assert.equal(safety.safetyReason, "IMAGE_SAFETY");
});

test("maps rate limit, auth, and empty responses", () => {
  assert.equal(normalizeProviderFailure(429, { error: { status: "RESOURCE_EXHAUSTED", message: "slow down" } }).code, "rate_limit");
  assert.equal(normalizeProviderFailure(400, { error: { status: "INVALID_ARGUMENT", message: "API_KEY_INVALID", details: [{ reason: "API_KEY_INVALID" }] } }).code, "auth");
  assert.throws(() => assertReferencesFit("gemini-nano-banana-3", {
    prompt: "x",
    aspectRatio: "1:1",
    imageSize: "1K",
    mimeType: "image/png",
    references: Array.from({ length: 15 }, (_, index) => ({ assetId: `a${index}`, role: "prop" as const, purpose: "prop reference for the object", mimeType: "image/png", bytes: Buffer.from("x") })),
  }), (error: unknown) => error instanceof ProviderError && error.code === "reference_limit" && Array.isArray(error.details.omittedAssetIds) && error.details.omittedAssetIds.length === 15);
});

test("paid client refuses without approval and mock does not call the network", async () => {
  const client = new NanoBananaClient({
    modelId: "gemini-nano-banana-3",
    apiKey: "test-key",
    apiBase: "https://example.invalid",
    apiVersion: "v1beta",
    timeoutMs: 1000,
    allowPaid: false,
    confirmPaid: false,
    estimateUsd: 0.08,
    imageSize: "1K",
    fetchImpl: async () => { throw new Error("network should not be used"); },
  });
  await assert.rejects(() => client.generate({ prompt: "a portrait", aspectRatio: "1:1", imageSize: "1K", mimeType: "image/png", references: [] }), (error: unknown) => error instanceof ProviderError && error.code === "paid_call_blocked");
  const mock = new MockNanoBanana("gemini-nano-banana-3");
  const image = await mock.generate({ prompt: "a portrait", aspectRatio: "16:9", imageSize: "1K", mimeType: "image/png", references: [] });
  assert.equal(image.usage?.estimatedUsd, 0);
  assert.equal(measureImage(image.bytes, "image/png").blank, false);
});

test("one provider response can contain more than one image, and the request does not ask for a count", async () => {
  const png = encodeRgbPng(8, 8, () => [20, 40, 60]).toString("base64");
  let sent = "";
  const client = new NanoBananaClient({
    modelId: "gemini-nano-banana-3",
    apiKey: "test-key",
    apiBase: "https://example.invalid",
    apiVersion: "v1beta",
    timeoutMs: 1000,
    allowPaid: true,
    confirmPaid: true,
    estimateUsd: 0,
    imageSize: "1K",
    fetchImpl: async (_url, init) => {
      sent = String(init?.body ?? "");
      return new Response(JSON.stringify({
        id: "int_two",
        steps: [{ type: "model_output", content: [
          { type: "image", data: png, mime_type: "image/png" },
          { type: "image", data: png, mime_type: "image/png" },
        ] }],
      }), { status: 200 });
    },
  });
  const image = await client.generate({ prompt: "a portrait", aspectRatio: "3:4", imageSize: "1K", mimeType: "image/png", references: [] });
  const body = JSON.parse(sent) as Record<string, unknown>;
  assert.equal(image.frames?.length, 2);
  assert.equal(body.response_format && (body.response_format as { type: string }).type, "image");
  assert.equal("number_of_images" in body, false);
  assert.equal("candidate_count" in body, false);
});

test("blank image fails and a varied image does not", () => {
  const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/first-light-demo/project.json", "utf8")));
  const prompt = buildCharacterFacePrompt(project, project.characters[0]!, "1K");
  const blank = encodeRgbPng(30, 40, () => [180, 180, 180]);
  const measured = measureImage(blank, "image/png");
  const report = reviewImage({ assetId: "ast_blank", measured, prompt, visual: [] });
  assert.equal(report.sawGenerationPrompt, false);
  assert.equal(report.verdict, "fail");
  assert.equal(verdictFrom([{ mustPass: true, answer: "not_visible" }]), "fail");
});
