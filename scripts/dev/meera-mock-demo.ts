import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { patternedPng } from "../../src/image/png.ts";
import { semanticItems } from "../../src/qc/semantic-reviewer.ts";
import { projectFixtureSchema, type ImageRequest, type ImageResponse } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { readFileSync } from "node:fs";
import { recordReviewDecision } from "../../src/review/decisions.ts";
import { requestDesignOptions } from "../../src/tools/lookdev.ts";
import { advancePipeline, selectDesignAndAdvance } from "../../src/workflows/advance.ts";
import { requestElementSources } from "../../src/workflows/run.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/meera-demo/project.json", "utf8")));
const store = new FileAssetStore("outputs");
let calls = 0;
const provider = {
  id: "nano-banana" as const,
  modelId: "gemini-nano-banana-3",
  mock: true,
  async generate(request: ImageRequest): Promise<ImageResponse> {
    calls += 1;
    return {
      modelId: "gemini-nano-banana-3",
      mimeType: "image/png",
      bytes: patternedPng(64, 80, calls),
      referenceAssetIds: request.references.map((item) => item.assetId),
    };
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
const selected = options.assets.find((asset) => asset.approval.state === "approved") ?? options.assets[0];
if (!selected) throw new Error("Meera design options were not saved.");
if (selected.approval.state !== "approved") {
  await selectDesignAndAdvance(box, project, selected.assetId, "reviewer");
}
for (const view of store.listAssets(project.projectId).filter((asset) => asset.deliverableType === "character_reference_sheet" && asset.approval.state === "pending")) {
  recordReviewDecision(store, { projectId: project.projectId, assetId: view.assetId, decision: "approve", reviewer: "reviewer" });
}
const result = await advancePipeline(box, project, "MEERA", { authorizeRepair: true });
const element = requestElementSources(store, project, "MEERA");
writeFileSync(join(store.projectDir(project.projectId), "generation-mode.json"), JSON.stringify({
  mode: "mock",
  label: "MOCK — NOT A REAL GENERATED IMAGE",
  provider: "gemini-nano-banana-3",
  paidCalls: 0,
}, null, 2));
const assets = store.listAssets(project.projectId).map((asset) => ({
  assetId: asset.assetId,
  type: asset.deliverableType,
  view: asset.view,
  sha256: asset.sha256,
  qcStatus: asset.qcStatus,
  workflowState: asset.workflowState,
  approval: asset.approval.state,
  parentAssetId: asset.parentAssetId,
}));
console.log(JSON.stringify({ stage: result.stage, mockCalls: calls, elementSources: element.sources.length, g1Locked: element.g1Locked, assets }, null, 2));
