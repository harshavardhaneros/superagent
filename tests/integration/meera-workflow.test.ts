import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { patternedPng } from "../../src/image/png.ts";
import { semanticItems } from "../../src/qc/semantic-reviewer.ts";
import { recordReviewDecision, reviewPacket } from "../../src/review/decisions.ts";
import { renderReviewPage } from "../../src/review/page.ts";
import { projectFixtureSchema, type ImageRequest, type ImageResponse } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { recordReferenceLibrary, requestDesignOptions } from "../../src/tools/lookdev.ts";
import { advancePipeline, selectDesignAndAdvance } from "../../src/workflows/advance.ts";
import { requestElementSources } from "../../src/workflows/run.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/meera-demo/project.json", "utf8")));

test("MOCK Meera completes design, sheet, elements, and five expressions without costume or G1", async () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "eros-meera-")));
  const provider = {
    id: "nano-banana" as const,
    modelId: "gemini-nano-banana-3",
    mock: true,
    async generate(request: ImageRequest): Promise<ImageResponse> {
      return { modelId: "gemini-nano-banana-3", mimeType: "image/png", bytes: patternedPng(), referenceAssetIds: request.references.map((item) => item.assetId) };
    },
  };
  const box = {
    store,
    provider,
    imageSize: "1K" as const,
    semanticReviewer: async (request: { checklist: Parameters<typeof semanticItems>[0] }) => ({
      runtimeReady: true,
      instruction: "Compare the pictures only.",
      answers: semanticItems(request.checklist).map((item) => ({
        item: item.item,
        answer: "pass" as const,
        evidence: item.item === "mark_side" ? "The mark is screen-right; she faces the camera, so it is her own left." : "The painted sample shows the required visible fact.",
        confidence: 0.95,
      })),
    }),
  };
  const options = await requestDesignOptions({ project, characterCode: "MEERA", hero: true }, box);
  assert.equal(options.assets.length, 3);
  assert.equal(options.selected, false);
  const selected = await selectDesignAndAdvance(box, project, options.assets[0]!.assetId, "reviewer");
  assert.equal(selected.approvalState, "approved");
  assert.equal(selected.advance.stage, "waiting_for_design_selection");
  assert.equal(store.listAssets(project.projectId).some((asset) => asset.deliverableType === "expression_set"), false);
  assert.throws(() => requestElementSources(store, project, "MEERA"), /scripted approval|Studio|G1/);
  assert.throws(() => recordReferenceLibrary(store, project, "MEERA", "reviewer"), /script cannot/);
  assert.equal(existsSync(join(store.projectDir(project.projectId), "g1.json")), false);
  const html = renderReviewPage({ projectId: project.projectId, ...reviewPacket(store, project.projectId, project) });
  assert.match(html, /MOCK — NOT A REAL GENERATED IMAGE/);
  assert.equal(html.includes("checked"), false);
  assert.match(html, /Expression-set completion: not complete/);
  assert.match(html, /G1 Look and Voice lock is not recorded/);
});

test("MOCK Meera angry repair stops at needs_person without edit or another model", async () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "eros-meera-repair-")));
  let calls = 0;
  const provider = {
    id: "nano-banana" as const,
    modelId: "gemini-nano-banana-3",
    mock: true,
    async generate(request: ImageRequest): Promise<ImageResponse> {
      calls += 1;
      return { modelId: "gemini-nano-banana-3", mimeType: "image/png", bytes: patternedPng(64, 80, calls), referenceAssetIds: request.references.map((item) => item.assetId) };
    },
  };
  const box = {
    store,
    provider,
    imageSize: "1K" as const,
    semanticReviewer: async (request: { checklist: Parameters<typeof semanticItems>[0]; expressionId?: string }) => ({
      runtimeReady: true,
      instruction: "Compare the pictures only.",
      answers: semanticItems(request.checklist).map((item) => ({
        item: item.item,
        answer: request.expressionId === "angry" && item.item === "expression_match" ? "fail" as const : "pass" as const,
        evidence: request.expressionId === "angry" && item.item === "expression_match"
          ? "The face stays calm. Controlled irritation is not visible."
          : item.item === "mark_side"
            ? "The mark is screen-right; she faces the camera, so it is her own left."
            : "The painted sample shows the required visible fact.",
        confidence: 0.95,
      })),
    }),
  };
  const options = await requestDesignOptions({ project, characterCode: "MEERA", hero: true }, box);
  await selectDesignAndAdvance(box, project, options.assets[0]!.assetId, "reviewer");
  for (const view of store.listAssets(project.projectId).filter((asset) => asset.deliverableType === "character_reference_sheet")) {
    recordReviewDecision(store, { projectId: project.projectId, assetId: view.assetId, decision: "approve", reviewer: "reviewer" });
  }
  const before = calls;
  const expressions = await advancePipeline(box, project, "MEERA", { authorizeRepair: true });
  assert.equal(expressions.stage, "waiting_for_design_selection");
  assert.equal(calls, before);
  assert.equal(store.listAssets(project.projectId).some((asset) => asset.deliverableType === "expression_set"), false);
  assert.equal(store.listAssets(project.projectId).some((asset) => asset.deliverableType === "costume_reference"), false);
});
