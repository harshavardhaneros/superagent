import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { patternedPng } from "../../src/image/png.ts";
import { recordReviewDecision } from "../../src/review/decisions.ts";
import { startReviewServer } from "../../src/review/server.ts";
import { projectFixtureSchema, type ImageRequest, type ImageResponse, type ProjectFixture, type QcReport } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { advancePipeline } from "../../src/workflows/advance.ts";
import { characterReferenceGateComplete, isLastLetterProject, readG1, selectedDesign } from "../../src/workflows/gates.ts";
import { summarizeProjectStages } from "../../src/workflows/stage-progress.ts";
import { runReferenceSheet } from "../../src/workflows/run.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));

const TECHNICAL = ["image_readable", "aspect_ratio", "not_blank", "no_unwanted_text", "no_watermark"] as const;

function passQc(assetId: string): QcReport {
  return {
    assetId,
    verdict: "pass",
    answers: TECHNICAL.map((item) => ({
      item,
      mustPass: true,
      answer: "pass" as const,
      evidence: "Technical check passed.",
      source: "deterministic" as const,
    })),
    reviewer: "qc-reviewer",
    sawGenerationPrompt: false,
    createdAt: new Date().toISOString(),
  };
}

function savePassDesign(store: FileAssetStore, fixture: ProjectFixture, characterCode: string, designOptionId: string) {
  const bytes = patternedPng();
  return store.saveAsset(
    {
      projectId: fixture.projectId,
      deliverableType: "character_design",
      entityCode: characterCode,
      promptVersion: "1.0.0",
      recipeId: "character_face",
      modelId: "gemini-nano-banana-3",
      referenceAssetIds: [],
      width: 768,
      height: 1024,
      mimeType: "image/png",
      bytes,
      inputsHash: designOptionId,
      qcStatus: "pass",
      revision: 1,
      promptText: "test design",
      designOptionId,
    },
    passQc("pending"),
    "integration-test",
  );
}

function savePassReferenceView(store: FileAssetStore, fixture: ProjectFixture, characterCode: string, designId: string, view: string) {
  const bytes = patternedPng();
  return store.saveAsset(
    {
      projectId: fixture.projectId,
      deliverableType: "character_reference_sheet",
      entityCode: characterCode,
      view,
      parentAssetId: designId,
      referenceAssetIds: [designId],
      promptVersion: "1.0.0",
      recipeId: "character_reference_sheet",
      modelId: "gemini-nano-banana-3",
      width: 768,
      height: 1024,
      mimeType: "image/png",
      bytes,
      inputsHash: `${characterCode}-${view}`,
      qcStatus: "pass",
      revision: 1,
      promptText: "test reference",
    },
    passQc("pending"),
    "integration-test",
  );
}

function tools(store: FileAssetStore) {
  return {
    store,
    provider: {
      id: "nano-banana" as const,
      modelId: "gemini-nano-banana-3",
      mock: true,
      async generate(request: ImageRequest): Promise<ImageResponse> {
        return {
          modelId: "gemini-nano-banana-3",
          mimeType: "image/png",
          bytes: patternedPng(),
          referenceAssetIds: request.references.map((item) => item.assetId),
        };
      },
    },
    imageSize: "1K" as const,
    semanticReviewer: async () => ({
      runtimeReady: true,
      instruction: "mock",
      answers: [] as Array<{ item: string; answer: "pass"; evidence: string; confidence: number }>,
    }),
  };
}

async function studioApprove(
  store: FileAssetStore,
  fixture: typeof project,
  assetId: string,
  live: boolean,
  onApproved: NonNullable<Parameters<typeof startReviewServer>[0]["onApproved"]>,
) {
  const started = await startReviewServer({ store, projectId: fixture.projectId, project: fixture, port: 0, live, onApproved });
  try {
    const response = await fetch(new URL("/api/decisions", started.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        projectId: fixture.projectId,
        assetId,
        decision: "approve",
        reviewer: "harsha.studio",
        note: "Studio approval for pipeline test.",
      }),
    });
    const body = (await response.json()) as { error?: string; advance?: { generated?: string[] } };
    return { status: response.status, body };
  } finally {
    await new Promise<void>((resolve) => started.server.close(() => resolve()));
  }
}

test("The Last Letter project flag is recognized", () => {
  assert.equal(isLastLetterProject("THE_LAST_LETTER"), true);
  assert.equal(isLastLetterProject("AARAV_DEMO"), false);
});

test("script-only approval does not replace Studio channel but g1_only still auto-advances on QC pass", async () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "tll-pipe-")));
  const design = savePassDesign(store, project, "CHAR_KAVYA", "kavya-opt-a");
  recordReviewDecision(store, { projectId: project.projectId, assetId: design.assetId, decision: "approve", reviewer: "script" });
  assert.equal(store.getAsset(project.projectId, design.assetId).approval.channel, "script");
  const advance = await advancePipeline(tools(store), project, "CHAR_KAVYA");
  assert.equal(advance.stage, "reference_views");
  assert.ok(store.listAssets(project.projectId).some((a) => a.deliverableType === "character_reference_sheet"));
});

test("Kavya Studio design approval unlocks reference views for Kavya only", async () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "tll-pipe-")));
  const deps = tools(store);
  const kavya = savePassDesign(store, project, "CHAR_KAVYA", "kavya-opt-a");
  savePassDesign(store, project, "CHAR_ARJUN", "arjun-opt-a");
  const response = await studioApprove(store, project, kavya.assetId, true, async (asset, fx) => advancePipeline(deps, fx, asset.entityCode));
  assert.equal(response.status, 200, response.body.error);
  assert.ok((response.body.advance?.generated?.length ?? 0) > 0);
  const refs = store.listAssets(project.projectId).filter((a) => a.deliverableType === "character_reference_sheet" && a.entityCode === "CHAR_KAVYA");
  assert.equal(refs.length, 4);
  assert.equal(store.listAssets(project.projectId).some((a) => a.deliverableType === "character_reference_sheet" && a.entityCode === "CHAR_ARJUN"), false);
  assert.ok(selectedDesign(store, project.projectId, "CHAR_KAVYA", project));
  assert.ok(selectedDesign(store, project.projectId, "CHAR_ARJUN", project));
});

test("expressions cannot start before every character reference gate completes under g1_only", async () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "tll-pipe-")));
  const deps = tools(store);
  const design = savePassDesign(store, project, "CHAR_KAVYA", "kavya-opt-a");
  const designApproval = await studioApprove(store, project, design.assetId, false, async () => advancePipeline(deps, project, "CHAR_KAVYA"));
  assert.equal(designApproval.status, 200, designApproval.body.error);
  for (const view of ["front", "three_quarter", "profile", "back"] as const) {
    const asset = savePassReferenceView(store, project, "CHAR_KAVYA", design.assetId, view);
    const res = await studioApprove(store, project, asset.assetId, false, async () => advancePipeline(deps, project, "CHAR_KAVYA"));
    assert.equal(res.status, 200, res.body.error);
  }
  assert.equal(characterReferenceGateComplete(store, project, "CHAR_KAVYA"), true);
  assert.equal(readG1(store, project.projectId), undefined);
  const advance = await advancePipeline(deps, project, "CHAR_KAVYA");
  assert.equal(advance.stage, "waiting_for_reference_approval");
  const snap = summarizeProjectStages(store, project);
  assert.equal(snap.expressionsEligible, false);
  assert.equal(snap.g1Locked, false);
});

test("runReferenceSheet proceeds for QC-pass parent design under g1_only without Studio selection", async () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "tll-pipe-")));
  const design = savePassDesign(store, project, "CHAR_KAVYA", "kavya-opt-a");
  const sheet = await runReferenceSheet({ project, characterCode: "CHAR_KAVYA", identityAssetId: design.assetId }, tools(store));
  assert.equal(sheet.status, "completed");
});