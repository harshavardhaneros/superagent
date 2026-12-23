import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { patternedPng } from "../../src/image/png.ts";
import { semanticItems } from "../../src/qc/semantic-reviewer.ts";
import { reviewPacket } from "../../src/review/decisions.ts";
import { renderReviewPage } from "../../src/review/page.ts";
import { projectFixtureSchema, type ImageRequest, type ImageResponse } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { advancePipeline, expressionGate } from "../../src/workflows/advance.ts";
import { runCharacterDesign } from "../../src/workflows/run.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/anaya-demo/project.json", "utf8")));

function tools(answer: "pass" | "not_visible" = "pass") {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "eros-anaya-")));
  let calls = 0;
  const provider = {
    id: "nano-banana" as const,
    modelId: "gemini-nano-banana-3",
    mock: true,
    async generate(request: ImageRequest): Promise<ImageResponse> {
      calls += 1;
      return { modelId: "gemini-nano-banana-3", mimeType: "image/png", bytes: patternedPng(), referenceAssetIds: request.references.map((item) => item.assetId) };
    },
  };
  const semanticReviewer = async (request: { checklist: Parameters<typeof semanticItems>[0] }) => ({
    runtimeReady: true,
    instruction: "Compare the pictures only.",
    answers: semanticItems(request.checklist).map((item) => ({
      item: item.item,
      answer,
      evidence: item.item === "mark_side" || item.item === "screen_side"
        ? "The mark is screen-left; she faces the camera, so it is her own right."
        : "The painted sample shows the required visible fact.",
      confidence: 0.95,
    })),
  });
  return { store, provider, imageSize: "1K" as const, semanticReviewer, calls: () => calls };
}

test("MOCK Anaya stays blocked until expression QC pass and human approval", async () => {
  const box = tools("not_visible");
  const design = await runCharacterDesign({ project, characterCode: "ANAYA", candidateCount: 3, maxAttempts: 1 }, box);
  assert.equal(design.assets.length, 3);
  assert.equal(design.selected, undefined);
  assert.equal(box.provider.mock, true);
  const waiting = await advancePipeline(box, project, "ANAYA");
  assert.equal(waiting.stage, "waiting_for_design_selection");
  const { selectDesignAndAdvance } = await import("../../src/workflows/advance.ts");
  const selected = await selectDesignAndAdvance(box, project, design.assets[0]!.assetId, "reviewer");
  assert.equal(selected.advance.stage, "waiting_for_design_selection");
  assert.equal(box.store.getAsset(project.projectId, design.assets[0]!.assetId).approval.channel, "script");
  assert.equal(box.store.listAssets(project.projectId).some((asset) => asset.deliverableType === "character_reference_sheet" || asset.deliverableType === "expression_set" || asset.deliverableType === "costume_reference"), false);
  const html = renderReviewPage({ projectId: project.projectId, ...reviewPacket(box.store, project.projectId, project) });
  assert.equal(html.includes("checked"), false);
  assert.match(html, /MOCK — NOT A REAL GENERATED IMAGE/);
  assert.ok(expressionGate(box, project, "ANAYA").includes("neutral"));
});

test("MOCK Anaya stops after expression checks and does not start costume", async () => {
  const box = tools("pass");
  const design = await runCharacterDesign({ project, characterCode: "ANAYA", candidateCount: 1, maxAttempts: 1 }, box);
  const { selectDesignAndAdvance } = await import("../../src/workflows/advance.ts");
  const selected = await selectDesignAndAdvance(box, project, design.assets[0]!.assetId, "reviewer");
  assert.equal(selected.advance.stage, "waiting_for_design_selection");
  const done = await advancePipeline(box, project, "ANAYA");
  assert.equal(done.stage, "waiting_for_design_selection");
  assert.equal(box.store.listAssets(project.projectId).some((asset) => asset.deliverableType === "costume_reference" || asset.deliverableType === "expression_set"), false);
  const { requestElementSources } = await import("../../src/workflows/run.ts");
  assert.throws(() => requestElementSources(box.store, project, "ANAYA"), /scripted approval|G1/);
});
