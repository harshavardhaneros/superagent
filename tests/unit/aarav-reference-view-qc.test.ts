import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildImageChecklist } from "../../src/qc/checklist-v2.ts";
import { assessStoredImage, readQcEvaluation } from "../../src/qc/enforce.ts";
import { patternedPng } from "../../src/image/png.ts";
import { identityObservationIncomplete, qcDisplayStatus } from "../../src/qc/observation-state.ts";
import { selectedDesign } from "../../src/workflows/gates.ts";
import { buildReferenceSheetPrompt, ownWords } from "../../src/prompts/recipes.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { needsLocalData } from "../helpers/local-data.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/aarav-demo/project.json", "utf8")));
const aarav = project.characters[0]!;

test("back reference view does not require face-only mark_side", () => {
  const checklist = buildImageChecklist({
    deliverableType: "character_reference_sheet",
    project,
    entityCode: "AARAV",
    referenceView: "back",
    references: [{
      assetId: "ast_parent",
      sha256: "a".repeat(64),
      role: "character_identity",
      approved: true,
      lineage: "current",
      deliverableType: "character_design",
    }],
  });
  assert.equal(checklist.find((item) => item.item === "mark_side"), undefined);
  assert.ok(checklist.some((item) => item.item === "requested_view_match"));
});

test("missing vision reviewer leaves observation incomplete not a judged identity fail", () => {
  const checklist = buildImageChecklist({
    deliverableType: "character_reference_sheet",
    project,
    entityCode: "AARAV",
    referenceView: "front",
    references: [{
      assetId: "ast_parent",
      sha256: "a".repeat(64),
      role: "character_identity",
      approved: true,
      lineage: "current",
      deliverableType: "character_design",
    }],
  });
  const assessed = assessStoredImage({
    asset: {
      assetId: "ast_test",
      projectId: "AARAV_DEMO",
      deliverableType: "character_reference_sheet",
      entityCode: "AARAV",
      promptVersion: "1.2.0",
      recipeId: "character_reference_sheet",
      modelId: "gemini-nano-banana-3",
      referenceAssetIds: ["ast_parent"],
      createdAt: new Date().toISOString(),
      width: 64,
      height: 80,
      mimeType: "image/png",
      filePath: "x",
      byteLength: 1,
      sha256: "b".repeat(64),
      inputsHash: "c".repeat(64),
      qcStatus: "fail",
      revision: 1,
      approval: { state: "pending" },
      reused: false,
      lineage: "current",
      view: "front",
    },
    bytes: patternedPng(),
    project,
    aspectRatio: "3:4",
    references: [{
      assetId: "ast_parent",
      sha256: "a".repeat(64),
      role: "character_identity",
      approved: true,
      lineage: "current",
      deliverableType: "character_design",
    }],
    generationPrompt: "synthetic prompt text for absence check",
    semanticRuntimeReady: false,
  });
  assert.equal(assessed.report.workflowState, "clear");
  assert.equal(identityObservationIncomplete(assessed.report, assessed.evaluation), true);
  assert.equal(qcDisplayStatus("fail", assessed.report, assessed.evaluation), "pending");
});

test("Aarav reference-sheet prompt serialization uses male pronouns", () => {
  const { possessive } = ownWords(aarav);
  assert.equal(possessive, "his");
  const prompt = buildReferenceSheetPrompt(project, aarav, "1K", [
    { index: 1, assetId: "ast_parent", role: "character_identity", purpose: "approved identity" },
  ], ["front"]);
  assert.match(prompt.text, /\bhis own right\b|own-right eyebrow/);
  assert.doesNotMatch(prompt.text, /\bher own\b/);
});

test("stored Aarav reference views used QC-pass parent and valid studio selection path", needsLocalData("outputs/AARAV_DEMO"), () => {
  const store = new FileAssetStore("outputs");
  const design = selectedDesign(store, "AARAV_DEMO", "AARAV");
  assert.equal(design?.assetId, "ast_b7ade2f3-1067-4cbe-90f0-2dec34b4c48a");
  const views = store.listAssets("AARAV_DEMO").filter((asset) => asset.deliverableType === "character_reference_sheet");
  assert.equal(views.length, 4);
  for (const view of views) {
    assert.equal(view.parentAssetId, design?.assetId);
    assert.equal(view.referenceAssetIds.includes(design!.assetId), true);
    const placeholder = JSON.parse(readFileSync(`${store.projectDir("AARAV_DEMO")}/assets/${view.assetId}/qc.json`, "utf8"));
    assert.equal(placeholder.sawGenerationPrompt, false);
    assert.equal(identityObservationIncomplete(placeholder, null), true, `placeholder qc.json for ${view.view} stays vision-disconnected`);
    const evaluation = readQcEvaluation(store.projectDir("AARAV_DEMO"), view.assetId);
    if (evaluation?.semanticAvailable) {
      assert.equal(placeholder.verdict, "fail", "historical placeholder verdict is unchanged when authoritative QC exists");
    }
  }
});