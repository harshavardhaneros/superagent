import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { patternedPng } from "../../src/image/png.ts";
import { MockNanoBanana } from "../../src/providers/nano-banana.ts";
import { pixelMarkInspector, type VisualInspection, type VisualAnswer } from "../../src/qc/review.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { ProviderCallBook } from "../../src/cost/ledger.ts";
import { loadPricingCatalog } from "../../src/cost/pricing.ts";
import { prepareElementSources, requireApprovedCharacterSheet, routeDeliverable, runCharacterDesign, runCharacterRevision, runCostumeReference, runExpressions, runReferenceSheet } from "../../src/workflows/run.ts";
import { unobservedVisualInspector } from "../../src/qc/review.ts";
import { CANONICAL_PORTRAIT_COMPOSITION } from "../../src/prompts/recipes.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/first-light-demo/project.json", "utf8")));

function deps(inspector = pixelMarkInspector) {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "eros-image-")));
  const provider = new MockNanoBanana("gemini-nano-banana-3");
  return { store, provider, imageSize: "1K" as const, visualInspector: inspector };
}

test("character design saves a reviewable asset without a paid call", async () => {
  const tools = deps();
  const result = await runCharacterDesign({ project, characterCode: "MIRA", candidateCount: 1, maxAttempts: 2 }, tools);
  assert.equal(result.status, "completed");
  assert.equal(tools.provider.calls.length, 1);
  assert.equal(result.selected, undefined);
  const saved = result.assets[0]!;
  assert.equal(saved.approval.state, "pending");
  assert.equal(saved.entityCode, "MIRA");
  assert.equal(saved.modelId, "gemini-nano-banana-3");
  assert.equal(saved.referenceAssetIds.length, 0);
  assert.equal(saved.qcStatus, "fail");
  assert.equal(saved.workflowState, "needs_person");
  const qc = JSON.parse(readFileSync(join(tools.store.projectDir(project.projectId), "assets", saved.assetId, "qc.json"), "utf8"));
  assert.equal(qc.reviewer, "qc-reviewer");
  assert.equal(qc.sawGenerationPrompt, false);
  assert.equal(qc.answers.some((answer: { answer: string; source?: string }) => answer.answer === "pass" && answer.source === "visual"), false);
  const evaluation = JSON.parse(readFileSync(join(tools.store.projectDir(project.projectId), "qc-evaluations", `${saved.assetId}.json`), "utf8"));
  assert.equal(evaluation.semanticAvailable, false);
  assert.equal(evaluation.semanticallySelectable, false);
  assert.equal(evaluation.independentReviewer, "qc-reviewer");
  assert.equal(JSON.stringify(evaluation).includes(tools.provider.calls[0]!.prompt), false);
  assert.equal(readFileSync(join(tools.store.projectDir(project.projectId), "gallery.html"), "utf8").includes(saved.assetId), true);
});

test("reference sheet is blocked until the identity is approved, then sends that asset", async () => {
  const tools = deps();
  const design = await runCharacterDesign({ project, characterCode: "MIRA" }, tools);
  const blocked = await runReferenceSheet({ project, characterCode: "MIRA", identityAssetId: design.assets[0]!.assetId }, tools);
  assert.equal(blocked.status, "blocked");
  assert.equal(tools.provider.calls.length, 1);
  tools.store.approve(project.projectId, design.assets[0]!.assetId, "test-reviewer");
  const sheet = await runReferenceSheet({ project, characterCode: "MIRA", identityAssetId: design.assets[0]!.assetId }, tools);
  assert.equal(sheet.status, "blocked");
  assert.match(sheet.message, /Studio selection|scripted approval|QC/);
  assert.equal(tools.provider.calls.length, 1);
});

test("an unauthorized repair does not call the provider again", async () => {
  let calls = 0;
  const alwaysFail = (_input: VisualInspection): VisualAnswer[] => {
    calls += 1;
    return [{ item: "mark_side", answer: "fail", evidence: "The mole is missing on screen-right." }, { item: "single_person", answer: "pass", evidence: "One subject region is visible." }, { item: "age_appearance", answer: "pass", evidence: "The subject reads as an adult." }, { item: "identity_features", answer: "pass", evidence: "Hair and face region are present." }];
  };
  const tools = deps(alwaysFail);
  const result = await runCharacterDesign({ project, characterCode: "MIRA", maxAttempts: 2 }, tools);
  assert.equal(calls, 0);
  assert.equal(tools.provider.calls.length, 1);
  assert.equal(result.attempts, 1);
  assert.equal(result.assets.length, 1);
  assert.equal(result.assets[0]?.qcStatus, "fail");
  assert.equal(result.assets[0]?.workflowState, "needs_person");
  assert.equal(result.selected, undefined);
  assert.equal(result.assets[0]?.approval.state, "pending");
});

test("three concepts stay distinct and an unapproved concept cannot feed the sheet", async () => {
  const tools = deps();
  const result = await runCharacterDesign({ project, characterCode: "MIRA", candidateCount: 3, maxAttempts: 1 }, tools);
  assert.equal(result.assets.length, 3);
  assert.equal(tools.provider.calls.length, 3);
  assert.equal(new Set(tools.provider.calls.map((call) => call.prompt)).size, 3);
  for (const call of tools.provider.calls) {
    assert.equal(call.references.length, 0);
    assert.equal(call.prompt.includes(CANONICAL_PORTRAIT_COMPOSITION), true);
    assert.doesNotMatch(call.prompt, /closer crop/);
  }
  assert.equal(result.comparison?.authority, "human");
  assert.equal(result.comparison?.eligibleAssetId, null);
  assert.equal(result.comparison?.productionSelection, false);
  assert.equal(result.assets.every((asset) => asset.approval.state === "pending"), true);
  assert.equal(result.assets.some((asset) => asset.assetId === result.comparison?.recommendedAssetId), true);
  const blocked = await runReferenceSheet({ project, characterCode: "MIRA", identityAssetId: result.assets[0]!.assetId }, tools);
  assert.equal(blocked.status, "blocked");
  assert.throws(() => requireApprovedCharacterSheet(tools.store, project.projectId, "MIRA", project), /approved character reference sheet/);
});

test("a revision keeps the parent and stays unapproved", async () => {
  const tools = deps();
  const design = await runCharacterDesign({ project, characterCode: "MIRA", candidateCount: 1, maxAttempts: 1 }, tools);
  const revised = await runCharacterRevision({ project, characterCode: "MIRA", parentAssetId: design.assets[0]!.assetId, note: "Soften only the front light." }, tools);
  assert.equal(revised.selected, undefined);
  assert.equal(revised.assets[0]?.approval.state, "pending");
  assert.equal(revised.assets[0]?.parentAssetId, design.assets[0]!.assetId);
  assert.equal(tools.store.getAsset(project.projectId, design.assets[0]!.assetId).lineage, "current");
  assert.equal(tools.store.getAsset(project.projectId, revised.assets[0]!.assetId).lineage, "current");
  assert.match(tools.provider.calls[1]!.prompt, /Image 1 is the selected concept/);
  assert.match(tools.provider.calls[1]!.prompt, /Soften only the front light/);
});

test("the call cap stops further concepts without dropping the ones already saved", async () => {
  const tools = deps();
  const book = ProviderCallBook.memory({ totalUsd: "5.00000000", maxCalls: 1, maxPerCallUsd: null });
  const provider = {
    id: "nano-banana" as const,
    mock: false,
    modelId: "gemini-nano-banana-3",
    async generate() {
      return { modelId: "gemini-nano-banana-3", mimeType: "image/png", bytes: patternedPng(), referenceAssetIds: [] as string[] };
    },
  };
  const result = await runCharacterDesign({ project, characterCode: "MIRA", candidateCount: 3, maxAttempts: 1 }, { store: tools.store, provider, imageSize: "1K", ledger: book, catalog: loadPricingCatalog() });
  assert.equal(result.assets.length, 1);
  assert.match(result.message, /Paid call cap reached/);
  assert.equal(result.assets[0]?.providerCallId !== undefined, true);
  assert.equal(book.list().length, 1);
});

test("expressions and costume wait for the approved views, then keep their own lineage", async () => {
  const tools = deps();
  const design = await runCharacterDesign({ project, characterCode: "MIRA", candidateCount: 2, maxAttempts: 1 }, tools);
  const blockedExpressions = await runExpressions({ project, characterCode: "MIRA" }, tools);
  assert.equal(blockedExpressions.status, "blocked");
  tools.store.approve(project.projectId, design.assets[0]!.assetId, "reviewer");
  const views = await runReferenceSheet({ project, characterCode: "MIRA", identityAssetId: design.assets[0]!.assetId }, tools);
  assert.equal(views.status, "blocked");
  const blockedCostume = await runCostumeReference({ project, characterCode: "MIRA", costumeCode: "MIRA_DAY_01" }, tools);
  assert.equal(blockedCostume.status, "blocked");
  const expressions = await runExpressions({ project, characterCode: "MIRA" }, tools);
  assert.equal(expressions.status, "blocked");
  assert.equal(expressions.assets.length, 0);
  assert.equal(tools.store.listAssets(project.projectId).some((asset) => asset.deliverableType === "costume_reference"), false);
});

test("an unobserved portrait stays blocked and the prompt is not in the QC packet", async () => {
  const tools = deps(unobservedVisualInspector);
  const result = await runCharacterDesign({ project, characterCode: "MIRA", candidateCount: 1, maxAttempts: 1 }, tools);
  assert.equal(result.assets[0]?.qcStatus, "fail");
  assert.equal(result.assets[0]?.workflowState, "needs_person");
  assert.equal(result.selected, undefined);
  const qc = JSON.parse(readFileSync(join(tools.store.projectDir(project.projectId), "assets", result.assets[0]!.assetId, "qc.json"), "utf8"));
  assert.equal(qc.sawGenerationPrompt, false);
  assert.equal(qc.answers.some((answer: { evidence: string }) => answer.evidence.includes("Semantic review is pending")), true);
});

test("element sources are the approved pictures and do not start video", async () => {
  const tools = deps();
  const design = await runCharacterDesign({ project, characterCode: "MIRA", candidateCount: 1, maxAttempts: 1 }, tools);
  tools.store.approve(project.projectId, design.assets[0]!.assetId, "reviewer");
  const views = await runReferenceSheet({ project, characterCode: "MIRA", identityAssetId: design.assets[0]!.assetId }, tools);
  assert.equal(views.status, "blocked");
  const costume = await runCostumeReference({ project, characterCode: "MIRA", costumeCode: "MIRA_DAY_01" }, tools);
  assert.equal(costume.status, "blocked");
  assert.throws(() => prepareElementSources(tools.store, project, "MIRA", "MIRA_DAY_01"), /approved character reference sheet|approved costume|G1|Studio/);
  assert.equal(costume.assets.length, 0);
});

test("coordinator routes the remaining still deliverables", () => {
  assert.equal(routeDeliverable("character_design").implemented, true);
  assert.equal(routeDeliverable("expression_set").milestone, 3);
  assert.equal(routeDeliverable("costume_reference").implemented, true);
  assert.equal(routeDeliverable("prop_reference").implemented, true);
  assert.equal(routeDeliverable("location_design").implemented, true);
  assert.equal(routeDeliverable("scene_key").agent, "location-scene-designer");
  assert.equal(routeDeliverable("storyboard_frame").implemented, true);
  assert.equal(routeDeliverable("keyframe_first").implemented, true);
  assert.equal(routeDeliverable("frame_patch").implemented, true);
});
