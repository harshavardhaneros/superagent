import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { patternedPng } from "../../src/image/png.ts";
import { semanticItems } from "../../src/qc/semantic-reviewer.ts";
import { recordReviewDecision } from "../../src/review/decisions.ts";
import { startReviewServer } from "../../src/review/server.ts";
import { projectFixtureSchema, type ImageRequest, type ImageResponse, type ProjectFixture } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { recordReferenceLibrary } from "../../src/tools/lookdev.ts";
import { advancePipeline } from "../../src/workflows/advance.ts";
import { readG1 } from "../../src/workflows/gates.ts";
import type { WorkflowVisionReviewRequest } from "../../src/qc/workflow-vision-reviewer.ts";
import { requestElementSources, runCostumeReference, runExpressions, runReferenceSheet } from "../../src/workflows/run.ts";
import { mockSemanticEvidenceForItem } from "../helpers/v2-simple-semantic-mock.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/meera-gating/project.json", "utf8")));

function box(mode: "pass" | "back-not-visible" | "design-fail" = "pass") {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "eros-gate-")));
  const provider = {
    id: "nano-banana" as const,
    modelId: "gemini-nano-banana-3",
    mock: true,
    async generate(request: ImageRequest): Promise<ImageResponse> {
      return { modelId: "gemini-nano-banana-3", mimeType: "image/png", bytes: patternedPng(), referenceAssetIds: request.references.map((item) => item.assetId) };
    },
  };
  return {
    store,
    provider,
    imageSize: "1K" as const,
    semanticReviewer: async (request: WorkflowVisionReviewRequest) => ({
      runtimeReady: true,
      instruction: "Compare the pictures only.",
      answers: semanticItems(request.checklist).map((item) => {
        const hidden = (mode === "back-not-visible" && request.referenceView === "back" && item.item === "character_identity")
          || (mode === "design-fail" && request.deliverableType === "character_design" && item.item === "character_traits_and_marks");
        return {
          item: item.item,
          answer: hidden ? (mode === "back-not-visible" ? "not_visible" as const : "fail" as const) : "pass" as const,
          evidence: hidden
            ? "The braid cannot be certified from this view."
            : mockSemanticEvidenceForItem(item.item),
          confidence: 0.95,
        };
      }),
    }),
  };
}

async function studio(store: FileAssetStore, fixture: ProjectFixture, assetId: string, decision: "approve" | "reject" = "approve", note?: string) {
  const started = await startReviewServer({ store, projectId: fixture.projectId, project: fixture, port: 0 });
  try {
    const response = await fetch(new URL("/api/decisions", started.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ projectId: fixture.projectId, assetId, decision, reviewer: "harsha", note }),
    });
    return { status: response.status, body: await response.json() as { error?: string } };
  } finally {
    await new Promise<void>((resolve) => started.server.close(() => resolve()));
  }
}

test("a scripted approval does not select a design or start the sheet", async () => {
  const tools = box();
  const { runCharacterDesign } = await import("../../src/workflows/run.ts");
  const design = await runCharacterDesign({ project, characterCode: "MEERA", candidateCount: 3, maxAttempts: 1 }, tools);
  assert.equal(design.assets.length, 3);
  const pending = await advancePipeline(tools, project, "MEERA");
  assert.equal(pending.stage, "waiting_for_design_selection");
  assert.equal(pending.generated.length, 0);
  const scripted = recordReviewDecision(tools.store, { projectId: project.projectId, assetId: design.assets[0]!.assetId, decision: "approve", reviewer: "reviewer" });
  assert.equal(scripted.asset.approval.channel, "script");
  const sheet = await runReferenceSheet({ project, characterCode: "MEERA", identityAssetId: design.assets[0]!.assetId }, tools);
  assert.equal(sheet.status, "blocked");
  assert.match(sheet.message, /scripted approval/);
  const after = await advancePipeline(tools, project, "MEERA");
  assert.equal(after.stage, "waiting_for_design_selection");
  assert.equal(tools.store.listAssets(project.projectId).some((asset) => asset.deliverableType === "character_reference_sheet"), false);
  assert.throws(() => recordReferenceLibrary(tools.store, project, "MEERA", "reviewer"), /script cannot/);
  assert.throws(() => requestElementSources(tools.store, project, "MEERA"), /scripted approval|Studio|G1/);
  const expressions = await runExpressions({ project, characterCode: "MEERA" }, tools);
  assert.equal(expressions.status, "blocked");
  assert.equal(expressions.assets.length, 0);
});

test("Studio selection of a failed design does not start the sheet", async () => {
  const tools = box("design-fail");
  const { runCharacterDesign } = await import("../../src/workflows/run.ts");
  const design = await runCharacterDesign({ project, characterCode: "MEERA", candidateCount: 1, maxAttempts: 1 }, tools);
  assert.equal(design.assets[0]?.qcStatus, "fail");
  assert.equal((await studio(tools.store, project, design.assets[0]!.assetId)).status, 200);
  assert.equal(tools.store.getAsset(project.projectId, design.assets[0]!.assetId).approval.channel, "studio");
  const sheet = await runReferenceSheet({ project, characterCode: "MEERA", identityAssetId: design.assets[0]!.assetId }, tools);
  assert.equal(sheet.status, "blocked");
  assert.match(sheet.message, /failed or unresolved/);
  assert.equal(readG1(tools.store, project.projectId), undefined);
});

test("one not_visible view blocks G1 and expressions, and a real Studio library opens them", async () => {
  const hidden = box("back-not-visible");
  const { runCharacterDesign } = await import("../../src/workflows/run.ts");
  const design = await runCharacterDesign({ project, characterCode: "MEERA", candidateCount: 1, maxAttempts: 1 }, hidden);
  assert.equal((await studio(hidden.store, project, design.assets[0]!.assetId)).status, 200);
  assert.equal(hidden.store.getAsset(project.projectId, design.assets[0]!.assetId).approval.channel, "studio");
  const views = await advancePipeline(hidden, project, "MEERA");
  assert.equal(views.stage, "reference_views");
  const sheets = hidden.store.listAssets(project.projectId).filter((asset) => asset.deliverableType === "character_reference_sheet");
  assert.equal(sheets.length, 4);
  const back = sheets.find((asset) => asset.view === "back")!;
  assert.equal(back.qcStatus, "fail");
  for (const view of sheets) {
    const expected = view.view === "back" ? 409 : 200;
    assert.equal((await studio(hidden.store, project, view.assetId)).status, expected, view.view);
  }
  assert.equal(readG1(hidden.store, project.projectId), undefined);
  assert.equal(existsSync(join(hidden.store.projectDir(project.projectId), "g1.json")), false);
  const blocked = await runExpressions({ project, characterCode: "MEERA" }, hidden);
  assert.equal(blocked.assets.length, 0);
  assert.match(blocked.message, /not a QC pass|G1/);
  assert.throws(() => requestElementSources(hidden.store, project, "MEERA"), /QC pass|G1/);

  const ready = box("pass");
  const selected = await runCharacterDesign({ project, characterCode: "MEERA", candidateCount: 1, maxAttempts: 1 }, ready);
  assert.equal(selected.assets[0]?.qcStatus, "pass");
  const withoutPerson = await advancePipeline(ready, project, "MEERA");
  assert.equal(withoutPerson.stage, "waiting_for_design_selection");
  assert.equal((await studio(ready.store, project, selected.assets[0]!.assetId)).status, 200);
  const generated = await advancePipeline(ready, project, "MEERA");
  assert.equal(generated.stage, "reference_views");
  const passed = ready.store.listAssets(project.projectId).filter((asset) => asset.deliverableType === "character_reference_sheet");
  assert.equal(passed.every((view) => view.qcStatus === "pass"), true);
  const beforeApproval = await runExpressions({ project, characterCode: "MEERA" }, ready);
  assert.equal(beforeApproval.assets.length, 0);
  assert.equal(readG1(ready.store, project.projectId), undefined);
  for (const view of passed) assert.equal((await studio(ready.store, project, view.assetId)).status, 200);
  const g1 = readG1(ready.store, project.projectId);
  assert.equal(g1?.channel, "studio");
  assert.equal(g1?.by, "harsha");
  const expressions = await advancePipeline(ready, project, "MEERA");
  assert.equal(expressions.stage, "expressions");
  const saved = ready.store.listAssets(project.projectId).filter((asset) => asset.deliverableType === "expression_set");
  assert.deepEqual(saved.map((asset) => asset.view), ["neutral", "happy", "sad", "angry", "surprised"]);
  // Expressions are made from the face views only (front + three-quarter); back and profile views
  // pulled the face toward those poses (2026-12-22 audit).
  assert.equal(saved.every((asset) => asset.qcStatus === "pass" && asset.referenceAssetIds.length === 2), true);
  assert.equal(ready.store.listAssets(project.projectId).some((asset) => asset.deliverableType === "costume_reference"), false);
  const element = requestElementSources(ready.store, project, "MEERA");
  assert.equal(element.g1Locked, true);
  assert.equal(element.sources.length, 5);
  const beforeExpressionApproval = await runCostumeReference({ project, characterCode: "MEERA", costumeCode: "MEERA_DAY_01" }, ready);
  assert.equal(beforeExpressionApproval.status, "blocked");
  assert.match(beforeExpressionApproval.message, /Studio approval/);
  for (const expression of saved) {
    recordReviewDecision(ready.store, { projectId: project.projectId, assetId: expression.assetId, decision: "approve", reviewer: "reviewer" });
  }
  const scriptedCostume = await runCostumeReference({ project, characterCode: "MEERA", costumeCode: "MEERA_DAY_01" }, ready);
  assert.equal(scriptedCostume.status, "blocked");
  assert.match(scriptedCostume.message, /scripted approval/);
  for (const expression of saved) {
    ready.store.setApproval(project.projectId, expression.assetId, { state: "pending", at: "2026-12-15T00:00:00.000Z" });
  }
  for (const expression of saved) assert.equal((await studio(ready.store, project, expression.assetId)).status, 200);
  const costume = await runCostumeReference({ project, characterCode: "MEERA", costumeCode: "MEERA_DAY_01" }, ready);
  assert.equal(costume.assets.length, 1);
  assert.equal(costume.assets[0]?.referenceAssetIds.length, 4);
  assert.equal(ready.store.listAssets(project.projectId).some((asset) => asset.deliverableType === "prop_reference"), false);
});
