import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { loadPricingCatalog } from "../../src/cost/pricing.ts";
import { ProviderCallBook } from "../../src/cost/ledger.ts";
import { encodeRgbPng, patternedPng } from "../../src/image/png.ts";
import { compareDesignCandidates } from "../../src/look/compare.ts";
import { writePortraitRegistry } from "../../src/look/registry.ts";
import { assessStoredImage, productionEligibility, readQcEvaluation } from "../../src/qc/enforce.ts";
import { authorizeExplicitRequest, controlledRepairStep } from "../../src/qc/repair.ts";
import { qcReportSchema, projectFixtureSchema, type ImageRequest, type ImageResponse, type QcReport } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { prepareElementSources, runCharacterDesign, runCharacterRevision, runExpressions, runReferenceSheet } from "../../src/workflows/run.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/first-light-demo/project.json", "utf8")));
const blank = encodeRgbPng(64, 80, () => [120, 120, 120]);

function store() {
  return new FileAssetStore(mkdtempSync(join(tmpdir(), "eros-qc-enforce-")));
}

function blankProvider() {
  const calls: ImageRequest[] = [];
  return {
    calls,
    provider: {
      id: "nano-banana" as const,
      modelId: "gemini-nano-banana-3",
      mock: true,
      async generate(request: ImageRequest): Promise<ImageResponse> {
        calls.push(request);
        return { modelId: "gemini-nano-banana-3", mimeType: "image/png", bytes: blank, referenceAssetIds: request.references.map((item) => item.assetId) };
      },
    },
  };
}

test("a generated asset builds an independent packet and cannot pass while semantic review is unavailable", async () => {
  const root = store();
  const result = await runCharacterDesign({ project, characterCode: "MIRA", candidateCount: 1, maxAttempts: 2 }, {
    store: root,
    provider: { id: "nano-banana", modelId: "gemini-nano-banana-3", mock: true, async generate() {
      return { modelId: "gemini-nano-banana-3", mimeType: "image/png", bytes: patternedPng(), referenceAssetIds: [] };
    } },
    imageSize: "1K",
  });
  const asset = result.assets[0]!;
  const evaluation = readQcEvaluation(root.projectDir(project.projectId), asset.assetId);
  assert.ok(evaluation);
  assert.equal(evaluation.semanticAvailable, false);
  assert.equal(evaluation.semanticallySelectable, false);
  assert.equal(evaluation.approvalWritten, false);
  assert.equal(evaluation.storedReviewer, "qc-reviewer");
  assert.equal(evaluation.independentReviewer, "qc-reviewer");
  assert.equal(evaluation.sha256, asset.sha256);
  assert.equal(evaluation.inputsHash, asset.inputsHash);
  assert.equal(asset.qcStatus, "fail");
  assert.equal(asset.workflowState, "needs_person");
  assert.equal(asset.approval.state, "pending");
  const report = qcReportSchema.parse(JSON.parse(readFileSync(join(root.projectDir(project.projectId), "assets", asset.assetId, "qc.json"), "utf8")));
  assert.equal(report.reviewer, "qc-reviewer");
  assert.equal(report.answers.some((answer) => answer.answer === "pass" && answer.source === "visual"), false);
  assert.equal(result.selected, undefined);
  const eligibility = productionEligibility({ asset, evaluation, requireHumanApproval: false });
  assert.equal(eligibility.semanticallySelectable, false);
  assert.equal(eligibility.productionEligible, false);
});

test("the generation prompt is not copied into the independent packet", async () => {
  const root = store();
  const saved = root.saveAsset({
    projectId: project.projectId,
    deliverableType: "character_design",
    entityCode: "MIRA",
    promptVersion: "1.2.0",
    recipeId: "character_face",
    modelId: "gemini-nano-banana-3",
    referenceAssetIds: [],
    width: 64,
    height: 80,
    mimeType: "image/png",
    bytes: patternedPng(),
    inputsHash: "prompt-isolation",
    qcStatus: "needs_person",
    revision: 1,
    promptText: "UNIQUE_GENERATION_PROMPT_SENTENCE that must stay out of QC.",
  }, { assetId: "pending", verdict: "needs_person", answers: [], reviewer: "image-qc-reviewer", sawGenerationPrompt: false, createdAt: "2026-12-14T00:00:00.000Z" }, "test");
  const assessed = assessStoredImage({
    asset: saved,
    bytes: patternedPng(),
    project,
    aspectRatio: "3:4",
    references: [],
    generationPrompt: "UNIQUE_GENERATION_PROMPT_SENTENCE that must stay out of QC.",
  });
  assert.equal(JSON.stringify(assessed.packet).includes("UNIQUE_GENERATION_PROMPT_SENTENCE"), false);
  assert.equal(assessed.report.sawGenerationPrompt, false);
  assert.equal(assessed.evaluation.verdict === "pass", false);
});

test("character-design repair requires authorization, respects the cap, and does not call a provider from the controller", async () => {
  const root = store();
  const unauthorized = blankProvider();
  const held = await runCharacterDesign({ project, characterCode: "MIRA", maxAttempts: 4, authorizeRepair: false }, { store: root, provider: unauthorized.provider, imageSize: "1K" });
  assert.equal(unauthorized.calls.length, 1);
  assert.equal(held.assets.length, 1);
  assert.equal(held.assets[0]?.qcStatus, "fail");
  assert.equal(held.selected, undefined);

  const authorized = blankProvider();
  const repaired = await runCharacterDesign({ project, characterCode: "MIRA", maxAttempts: 4, authorizeRepair: true }, { store: root, provider: authorized.provider, imageSize: "1K" });
  assert.equal(authorized.calls.length, 3);
  assert.equal(repaired.assets.every((asset) => asset.modelId === "gemini-nano-banana-3"), true);
  assert.equal(repaired.assets.every((asset) => asset.approval.state === "pending"), true);
  assert.equal(repaired.selected, undefined);

  const lost = blankProvider();
  const ambiguous = await runCharacterDesign({ project, characterCode: "MIRA", maxAttempts: 4, authorizeRepair: true, responseLost: true }, { store: root, provider: lost.provider, imageSize: "1K" });
  assert.equal(lost.calls.length, 1);
  assert.equal(ambiguous.assets[0]?.qcStatus, "fail");

  const capped = blankProvider();
  const once = await runCharacterDesign({ project, characterCode: "MIRA", maxAttempts: 1, authorizeRepair: true }, { store: root, provider: capped.provider, imageSize: "1K" });
  assert.equal(capped.calls.length, 1);
  assert.equal(once.assets.length, 1);

  const plan = controlledRepairStep({
    verdict: "fail",
    completedAttempts: 1,
    maxAttempts: 4,
    sameRequestRepeated: true,
    promptRevised: true,
    editConfigured: false,
    alternativeModelConfigured: false,
    responseLost: false,
    executionAuthorized: true,
  });
  assert.equal(plan.callProvider, false);
  assert.equal(plan.action, "targeted_edit");
});

test("a lost revision is not sent, and an explicit revision stays one authorized call", async () => {
  const root = store();
  const provider = blankProvider();
  const design = await runCharacterDesign({ project, characterCode: "MIRA", maxAttempts: 1 }, { store: root, provider: provider.provider, imageSize: "1K" });
  const lost = await runCharacterRevision({ project, characterCode: "MIRA", parentAssetId: design.assets[0]!.assetId, note: "Soften only the front light.", responseLost: true }, { store: root, provider: provider.provider, imageSize: "1K" });
  assert.equal(lost.status, "blocked");
  assert.equal(provider.calls.length, 1);
  assert.equal(authorizeExplicitRequest({ responseLost: true }).allowed, false);
  const revised = await runCharacterRevision({ project, characterCode: "MIRA", parentAssetId: design.assets[0]!.assetId, note: "Soften only the front light." }, { store: root, provider: provider.provider, imageSize: "1K" });
  assert.equal(provider.calls.length, 2);
  assert.equal(revised.assets[0]?.approval.state, "pending");
  assert.equal(root.getAsset(project.projectId, design.assets[0]!.assetId).approval.state, "pending");
});

test("the budget lock still refuses an authorized repair", async () => {
  const root = store();
  const book = ProviderCallBook.memory({ totalUsd: "5.00000000", maxCalls: 1, maxPerCallUsd: null });
  let calls = 0;
  const result = await runCharacterDesign({ project, characterCode: "MIRA", maxAttempts: 3, authorizeRepair: true }, {
    store: root,
    imageSize: "1K",
    ledger: book,
    catalog: loadPricingCatalog(),
    provider: {
      id: "nano-banana",
      modelId: "gemini-nano-banana-3",
      mock: false,
      async generate() {
        calls += 1;
        return { modelId: "gemini-nano-banana-3", mimeType: "image/png", bytes: blank, referenceAssetIds: [] };
      },
    },
  });
  assert.equal(calls, 1);
  assert.equal(book.list().length, 1);
  assert.equal(result.assets.length, 1);
  assert.match(result.message, /Paid call cap reached|budget/i);
});

test("selection, reuse, and element sources reject unresolved and stale QC", async () => {
  const root = store();
  const design = await runCharacterDesign({ project, characterCode: "MIRA", candidateCount: 1, maxAttempts: 1 }, {
    store: root,
    imageSize: "1K",
    provider: { id: "nano-banana", modelId: "gemini-nano-banana-3", mock: true, async generate() {
      return { modelId: "gemini-nano-banana-3", mimeType: "image/png", bytes: patternedPng(), referenceAssetIds: [] };
    } },
  });
  const asset = design.assets[0]!;
  assert.equal(root.findReusable(project.projectId, asset.inputsHash, asset.recipeId), undefined);
  const missing = productionEligibility({ asset, evaluation: null, requireHumanApproval: false });
  assert.equal(missing.productionEligible, false);
  const evaluation = readQcEvaluation(root.projectDir(project.projectId), asset.assetId)!;
  const staleHash = productionEligibility({
    asset: { ...asset, sha256: "0".repeat(64) },
    evaluation,
    requireHumanApproval: false,
  });
  assert.equal(staleHash.semanticallySelectable, false);
  const staleLineage = productionEligibility({
    asset: { ...asset, lineage: "stale" },
    evaluation,
    requireHumanApproval: false,
  });
  assert.match(staleLineage.reason, /does not match|not selectable|lineage/);
  const comparison = compareDesignCandidates([{
    assetId: asset.assetId,
    designOptionId: "waves-tucked-own-right",
    prompt: "head-and-shoulders portrait, looking straight into the camera, calm neutral expression",
    width: asset.width,
    height: asset.height,
    qcStatus: "pass",
    productionEligible: false,
  }]);
  assert.equal(comparison.eligibleAssetId, null);
  assert.equal(comparison.productionSelection, false);
  root.approve(project.projectId, asset.assetId, "reviewer");
  assert.throws(() => prepareElementSources(root, project, "MIRA", "MIRA_DAY_01"), /approved character reference sheet|not an eligible element source/);
  const registryPath = writePortraitRegistry(root, project.projectId);
  const registry = JSON.parse(readFileSync(registryPath, "utf8")) as { productionReady: boolean; characters: { MIRA: { concepts: Array<{ productionEligible: boolean; qcStatus: string }> } } };
  assert.equal(registry.productionReady, false);
  assert.equal(registry.characters.MIRA.concepts[0]?.productionEligible, false);
  assert.equal(registry.characters.MIRA.concepts[0]?.qcStatus, asset.qcStatus);
});

test("expressions are stored and are not selected from the last file", async () => {
  const root = store();
  const provider = {
    id: "nano-banana" as const,
    modelId: "gemini-nano-banana-3",
    mock: true,
    async generate(request: ImageRequest): Promise<ImageResponse> {
      return { modelId: "gemini-nano-banana-3", mimeType: "image/png", bytes: patternedPng(), referenceAssetIds: request.references.map((item) => item.assetId) };
    },
  };
  const design = await runCharacterDesign({ project, characterCode: "MIRA", maxAttempts: 1 }, { store: root, provider, imageSize: "1K" });
  root.approve(project.projectId, design.assets[0]!.assetId, "reviewer");
  const sheet = await runReferenceSheet({ project, characterCode: "MIRA", identityAssetId: design.assets[0]!.assetId }, { store: root, provider, imageSize: "1K" });
  for (const view of sheet.assets) root.approve(project.projectId, view.assetId, "reviewer");
  const expressions = await runExpressions({ project, characterCode: "MIRA" }, { store: root, provider, imageSize: "1K" });
  assert.equal(expressions.status, "blocked");
  assert.equal(expressions.assets.length, 0);
  assert.equal(expressions.selected, undefined);
  assert.match(expressions.message, /scripted approval|G1|Studio/);
});

test("lineage invalidation and deletion stale only the affected descendants", () => {
  const root = store();
  const qc = (assetId: string): QcReport => ({ assetId, verdict: "needs_person", answers: [], reviewer: "image-qc-reviewer", sawGenerationPrompt: false, createdAt: "2026-12-14T00:00:00.000Z" });
  const png = patternedPng(8, 8);
  const save = (entity: string, references: string[], type: "character_design" | "expression_set" = "expression_set") => root.saveAsset({
    projectId: project.projectId,
    deliverableType: type,
    entityCode: entity,
    promptVersion: "1.2.0",
    recipeId: type === "character_design" ? "character_face" : "expression_set",
    modelId: "gemini-nano-banana-3",
    referenceAssetIds: references,
    width: 8,
    height: 8,
    mimeType: "image/png",
    bytes: png,
    inputsHash: `hash-${entity}`,
    qcStatus: "needs_person",
    revision: 1,
    promptText: "stored prompt",
  }, qc("pending"), "test");
  const upstream = save("UP", [], "character_design");
  const child = save("CHILD", [upstream.assetId]);
  const grandchild = save("GRAND", [child.assetId]);
  const unrelated = save("OTHER", []);
  const replacement = save("NEXT", [upstream.assetId]);
  root.invalidateDependentsOf(project.projectId, [upstream.assetId], [replacement.assetId]);
  assert.equal(root.getAsset(project.projectId, upstream.assetId).lineage, "current");
  assert.equal(root.getAsset(project.projectId, replacement.assetId).lineage, "current");
  assert.equal(root.getAsset(project.projectId, child.assetId).lineage, "stale");
  assert.equal(root.getAsset(project.projectId, grandchild.assetId).lineage, "stale");
  assert.equal(root.getAsset(project.projectId, unrelated.assetId).lineage, "current");
  const old = readQcEvaluation(root.projectDir(project.projectId), child.assetId);
  assert.equal(old, null);
  const approvalBefore = root.getAsset(project.projectId, upstream.assetId).approval.state;
  root.removeAsset(project.projectId, upstream.assetId);
  assert.equal(root.getAsset(project.projectId, replacement.assetId).lineage, "stale");
  assert.equal(root.getAsset(project.projectId, unrelated.assetId).lineage, "current");
  assert.throws(() => root.getAsset(project.projectId, upstream.assetId));
  assert.equal(approvalBefore, "pending");
});

test("an existing image-qc-reviewer report stays readable and does not become a second authority", () => {
  const legacy = qcReportSchema.parse({
    assetId: "ast_legacy",
    verdict: "needs_person",
    answers: [],
    reviewer: "image-qc-reviewer",
    sawGenerationPrompt: false,
    createdAt: "2026-12-14T00:00:00.000Z",
  });
  assert.equal(legacy.reviewer, "image-qc-reviewer");
  assert.equal(legacy.verdict, "needs_person");
  const eligibility = productionEligibility({
    asset: {
      assetId: "ast_legacy",
      sha256: "a".repeat(64),
      inputsHash: "same",
      lineage: "current",
      qcStatus: "pass",
      approval: { state: "approved", by: "reviewer", at: "2026-12-14T00:00:00.000Z" },
    },
    evaluation: {
      assetId: "ast_legacy",
      sha256: "a".repeat(64),
      inputsHash: "same",
      packetId: "packet",
      lineage: "current",
      verdict: "pass",
      semanticAvailable: false,
      semanticallySelectable: false,
      storedReviewer: "image-qc-reviewer",
      independentReviewer: "qc-reviewer",
      sawGenerationPrompt: false,
      approvalWritten: false,
    },
    requireHumanApproval: true,
  });
  assert.equal(eligibility.semanticallySelectable, false);
  assert.equal(eligibility.productionEligible, false);
});
