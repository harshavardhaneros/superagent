import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildImageChecklist } from "../../src/qc/checklist-v2.ts";
import { CHARACTER_DESIGN_QC_CHECKLIST_VERSION } from "../../src/qc/character-design-checklist.ts";
import { assessStoredImage } from "../../src/qc/enforce.ts";
import { resolveTaskQcMetadata } from "../../src/qc/task-qc-registry.ts";
import { verdictFrom, workflowStateFrom } from "../../src/qc/review.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FileAssetStore } from "../../src/storage/fs-store.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));

function semanticIds() {
  const items = buildImageChecklist({
    deliverableType: "character_design",
    project,
    entityCode: "CHAR_KAVYA",
    references: [],
  });
  return items.filter((row) => row.kind !== "technical" && !["image_readable", "aspect_ratio", "not_blank", "no_unwanted_text", "no_watermark", "colour_match", "format"].includes(row.item));
}

test("character_design_v2_simple has exactly two semantic mandatory checks", () => {
  const semantic = semanticIds();
  assert.deepEqual(semantic.map((r) => r.item).sort(), ["character_design_consistency", "character_traits_and_marks"]);
  assert.equal(resolveTaskQcMetadata("character_design").checklistVersion, CHARACTER_DESIGN_QC_CHECKLIST_VERSION);
});

test("design brief pass with technical pass yields pass verdict", () => {
  const items = buildImageChecklist({ deliverableType: "character_design", project, entityCode: "CHAR_KAVYA", references: [] });
  const answers = items.filter((r) => r.checkable && r.mustPass).map((r) => ({ mustPass: r.mustPass, answer: "pass" as const }));
  assert.equal(verdictFrom(answers), "pass");
});

test("major defect semantic fail fails verdict", () => {
  assert.equal(
    verdictFrom([
      { mustPass: true, answer: "pass" },
      { mustPass: true, answer: "fail" },
    ]),
    "fail",
  );
});

test("minor variation: optional technical fail on non-mustPass does not apply here; semantic-only pass with technical fail still fails", () => {
  assert.equal(
    verdictFrom([
      { mustPass: true, answer: "pass" },
      { mustPass: true, answer: "pass" },
      { mustPass: true, answer: "fail" },
    ]),
    "fail",
  );
});

test("missing reference does not block checklist construction", () => {
  const brief = semanticIds().find((r) => r.item === "character_traits_and_marks");
  assert.ok(brief?.unavailableReason?.includes("character card") || brief?.checkable);
});

test("unreadable image fails at technical layer", () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "cd-qc-")));
  const bytes = Buffer.from("not-an-image");
  const saved = store.saveAsset({
    projectId: project.projectId,
    deliverableType: "character_design",
    entityCode: "CHAR_KAVYA",
    promptVersion: "v1",
    recipeId: "character_face",
    modelId: "test",
    referenceAssetIds: [],
    width: 1,
    height: 1,
    mimeType: "image/png",
    bytes,
    inputsHash: "bad",
    qcStatus: "fail",
    revision: 1,
    promptText: "DO_NOT_LEAK_THIS_PROMPT",
  }, {
    assetId: "bad",
    verdict: "fail",
    answers: [{ item: "image_readable", mustPass: true, answer: "fail", evidence: "Unreadable.", source: "deterministic" }],
    reviewer: "qc-reviewer",
    sawGenerationPrompt: false,
    createdAt: new Date().toISOString(),
  }, "test");
  const asset = store.getAsset(project.projectId, saved.assetId);
  const result = assessStoredImage({
    asset,
    bytes,
    project,
    aspectRatio: "3:4",
    references: [],
    generationPrompt: "DO_NOT_LEAK_THIS_PROMPT",
    semanticAnswers: [],
    semanticRuntimeReady: false,
    semanticReviewerMode: "defer_to_agent",
  });
  assert.equal(result.report.verdict, "fail");
  assert.ok(result.report.answers.some((a) => a.item === "image_readable" && a.answer === "fail"));
});

test("low confidence pass triggers needs_person workflow state not G1", () => {
  const ws = workflowStateFrom([
    { mustPass: true, answer: "pass", confidence: 0.55 },
    { mustPass: true, answer: "pass", confidence: 0.9 },
  ]);
  assert.equal(ws, "needs_person");
});