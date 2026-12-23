import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { patternedPng } from "../../src/image/png.ts";
import { semanticItems } from "../../src/qc/semantic-reviewer.ts";
import { projectFixtureSchema, type ImageRequest, type ImageResponse } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { readFileSync } from "node:fs";
import { requestDesignOptions } from "../../src/tools/lookdev.ts";
import { advancePipeline } from "../../src/workflows/advance.ts";
import { readG1 } from "../../src/workflows/gates.ts";

const runId = "meera-gating-2026-12-15";
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/meera-gating/project.json", "utf8")));
const store = new FileAssetStore("outputs");
if (store.listAssets(project.projectId).length > 0) {
  console.log(JSON.stringify({ runId, status: "already_stored", assets: store.listAssets(project.projectId).map((asset) => asset.assetId) }));
  process.exit(0);
}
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
  semanticReviewer: async (request: { checklist: Parameters<typeof semanticItems>[0] }) => ({
    runtimeReady: true,
    instruction: "Compare the pictures only.",
    answers: semanticItems(request.checklist).map((item) => ({
      item: item.item,
      answer: "pass" as const,
      evidence: item.item === "mark_side"
        ? "The mark is screen-right; she faces the camera, so it is her own left."
        : "The painted sample shows the required visible fact.",
      confidence: 0.95,
    })),
  }),
};
const options = await requestDesignOptions({ project, characterCode: "MEERA", hero: true }, box);
const blocked = await advancePipeline(box, project, "MEERA");
writeFileSync(join(store.projectDir(project.projectId), "run.json"), JSON.stringify({
  runId,
  mode: "mock",
  label: "MOCK — NOT A REAL GENERATED IMAGE",
  humanSelection: "pending",
  g1: readG1(store, project.projectId) ?? null,
  downstream: blocked.stage,
  paidCalls: 0,
}, null, 2));
writeFileSync(join(store.projectDir(project.projectId), "generation-mode.json"), JSON.stringify({
  mode: "mock",
  label: "MOCK — NOT A REAL GENERATED IMAGE",
  runId,
}, null, 2));
console.log(JSON.stringify({
  runId,
  stage: blocked.stage,
  mockCalls: calls,
  g1: readG1(store, project.projectId) ?? null,
  assets: store.listAssets(project.projectId).map((asset) => ({
    assetId: asset.assetId,
    type: asset.deliverableType,
    qcStatus: asset.qcStatus,
    workflowState: asset.workflowState,
    approval: asset.approval.state,
    channel: asset.approval.channel ?? null,
    sha256: asset.sha256,
  })),
}, null, 2));
