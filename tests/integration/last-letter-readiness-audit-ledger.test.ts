import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { patternedPng } from "../../src/image/png.ts";
import { ProviderCallBook } from "../../src/cost/ledger.ts";
import { loadPricingCatalog } from "../../src/cost/pricing.ts";
import { buildImageChecklist } from "../../src/qc/checklist-v2.ts";
import { createWorkflowVisionReviewer } from "../../src/qc/workflow-vision-reviewer.ts";
import { semanticItems } from "../../src/qc/semantic-reviewer.ts";
import { startReviewServer } from "../../src/review/server.ts";
import { projectFixtureSchema, type ImageRequest, type ImageResponse } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { isStudioApproval, selectedDesign, sheetStartBlock, studioApprovalHashMismatch } from "../../src/workflows/gates.ts";
import { runCharacterDesign } from "../../src/workflows/run.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));

test("Studio approval audit records approvedSha256; bound hash mismatch blocks progression", async () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "tll-audit-")));
  const provider = {
    id: "nano-banana" as const,
    modelId: "gemini-nano-banana-3",
    mock: true,
    async generate(request: ImageRequest): Promise<ImageResponse> {
      return { modelId: "gemini-nano-banana-3", mimeType: "image/png", bytes: patternedPng(), referenceAssetIds: request.references.map((r) => r.assetId) };
    },
  };
  const semanticReviewer = async (request: { checklist: Parameters<typeof semanticItems>[0] }) => ({
    runtimeReady: true,
    instruction: "mock",
    answers: semanticItems(request.checklist).map((item) => ({
      item: item.item,
      answer: "pass" as const,
      evidence: item.item === "mark_side" ? "Screen-right brow scar matches own-left when facing camera." : "Visible feature matches labelled reference.",
      confidence: 0.95,
    })),
  });
  const design = (await runCharacterDesign({ project, characterCode: "CHAR_KAVYA", candidateCount: 1, maxAttempts: 1 }, { store, provider, imageSize: "1K", semanticReviewer })).assets[0]!;
  const started = await startReviewServer({ store, projectId: project.projectId, project, port: 0 });
  try {
    const res = await fetch(new URL("/api/decisions", started.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ projectId: project.projectId, assetId: design.assetId, decision: "approve", reviewer: "harsha.studio", note: "Hash audit test." }),
    });
    assert.equal(res.status, 200);
  } finally {
    await new Promise<void>((resolve) => started.server.close(() => resolve()));
  }
  const approved = store.getAsset(project.projectId, design.assetId);
  assert.equal(approved.approval.channel, "studio");
  assert.equal(approved.approval.approvedSha256, design.sha256);
  const audits = store.readReviewAudit(project.projectId) as Array<{ approvedSha256?: string; result: string }>;
  assert.ok(audits.some((e) => e.result === "applied" && e.approvedSha256 === design.sha256));
  store.setApproval(project.projectId, design.assetId, { ...approved.approval, approvedSha256: "a".repeat(64) });
  const mismatched = store.getAsset(project.projectId, design.assetId);
  assert.equal(studioApprovalHashMismatch(mismatched), true);
  assert.equal(isStudioApproval(mismatched), false);
  assert.equal(selectedDesign(store, project.projectId, "CHAR_KAVYA"), undefined);
  assert.match(sheetStartBlock(store, project.projectId, mismatched) ?? "", /hash/i);
});

test("vision QC ledger: success and ambiguous response (single fetch, needs_reconcile)", async () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "tll-ledger-")));
  const book = ProviderCallBook.memory({ totalUsd: "5.00000000", maxCalls: 30, maxPerCallUsd: null });
  const provider = {
    id: "nano-banana" as const,
    modelId: "gemini-nano-banana-3",
    mock: false,
    async generate(): Promise<ImageResponse> {
      return { modelId: "gemini-nano-banana-3", mimeType: "image/png", bytes: patternedPng(), referenceAssetIds: [] };
    },
  };
  const checklist = buildImageChecklist({ deliverableType: "character_design", project, entityCode: "CHAR_KAVYA", references: [] });
  const items = semanticItems(checklist);
  const checksJson = JSON.stringify({
    checks: items.slice(0, 3).map((item) => ({ item: item.item, answer: "pass", evidence: "Observable match in labelled image regions.", confidence: 0.9 })),
  });
  let fetches = 0;
  const fetchImpl: typeof fetch = async (url) => {
    fetches += 1;
    if (String(url).includes("generateContent")) {
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: checksJson }] }, finishReason: "STOP" }],
          usageMetadata: { promptTokenCount: 1200, candidatesTokenCount: 180 },
        }),
        { status: 200 },
      );
    }
    return new Response("{}", { status: 404 });
  };
  const reviewer = createWorkflowVisionReviewer(store, project.projectId, {
    apiBase: "https://generativelanguage.googleapis.com",
    apiKey: "test-key",
    authorized: true,
    visionModel: "gemini-3.1-pro-preview",
    ledger: book,
    fetchImpl,
  });
  const result = await runCharacterDesign(
    { project, characterCode: "CHAR_ARJUN", candidateCount: 1, maxAttempts: 1 },
    { store, provider, imageSize: "1K", catalog: loadPricingCatalog(), ledger: book, semanticReviewer: reviewer },
  );
  assert.equal(result.assets.length, 1);
  assert.ok(fetches >= 1);
  const calls = book.list();
  assert.ok(calls.some((c) => c.provider === "nano-banana" && c.workflowStep === "character_design"));
  assert.ok(calls.some((c) => c.provider === "gemini-vision" && c.workflowStep === "vision_qc"));
  fetches = 0;
  const ambiguousFetch: typeof fetch = async () => {
    fetches += 1;
    return new Response("not-json", { status: 200 });
  };
  const ambiguousReviewer = createWorkflowVisionReviewer(store, project.projectId, {
    apiBase: "https://generativelanguage.googleapis.com",
    apiKey: "test-key",
    authorized: true,
    visionModel: "gemini-3.1-pro-preview",
    ledger: book,
    fetchImpl: ambiguousFetch,
  });
  const asset = result.assets[0]!;
  const before = book.list().length;
  await ambiguousReviewer({
    checklist,
    images: [patternedPng()],
    project,
    deliverableType: "character_design",
    asset,
    references: [],
    forbiddenText: "canary-text-absent",
    referenceBytes: [],
  });
  assert.equal(fetches, 1);
  assert.equal(book.list().length, before + 1);
  assert.equal(book.list().at(-1)?.state, "needs_reconcile");
});

test("legacy studio approvals without approvedSha256 remain valid", () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "tll-legacy-")));
  const design = store.saveAsset(
    {
      projectId: project.projectId,
      deliverableType: "character_design",
      entityCode: "CHAR_KAVYA",
      promptVersion: "1",
      recipeId: "character_face",
      modelId: "gemini-nano-banana-3",
      referenceAssetIds: [],
      width: 64,
      height: 80,
      mimeType: "image/png",
      bytes: patternedPng(),
      inputsHash: "legacy",
      qcStatus: "pass",
      revision: 1,
      promptText: "t",
    },
    {
      assetId: "pending",
      verdict: "pass",
      answers: ["image_readable", "aspect_ratio", "not_blank", "no_unwanted_text", "no_watermark"].map((item) => ({
        item,
        mustPass: true,
        answer: "pass" as const,
        evidence: "ok",
        source: "deterministic" as const,
      })),
      reviewer: "qc-reviewer",
      sawGenerationPrompt: false,
      createdAt: new Date().toISOString(),
    },
    "test",
  );
  store.setApproval(project.projectId, design.assetId, { state: "approved", channel: "studio", by: "legacy", at: new Date().toISOString() });
  assert.equal(isStudioApproval(store.getAsset(project.projectId, design.assetId)), true);
});