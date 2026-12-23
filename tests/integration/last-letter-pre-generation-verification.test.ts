import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import test from "node:test";
import { patternedPng } from "../../src/image/png.ts";
import { ProviderCallBook } from "../../src/cost/ledger.ts";
import { loadPricingCatalog } from "../../src/cost/pricing.ts";
import { semanticItems } from "../../src/qc/semantic-reviewer.ts";
import { renderReviewPage } from "../../src/review/page.ts";
import { recordReviewDecision, reviewPacket } from "../../src/review/decisions.ts";
import { startReviewServer } from "../../src/review/server.ts";
import { projectFixtureSchema, type ImageRequest, type ImageResponse, type ProjectFixture, type QcReport } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { advancePipeline } from "../../src/workflows/advance.ts";
import { characterReferenceGateComplete, qcQualifies, readG1, selectedDesign } from "../../src/workflows/gates.ts";
import { runCharacterDesign } from "../../src/workflows/run.ts";
import { mockSemanticPassAnswers } from "../helpers/v2-simple-semantic-mock.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const TECHNICAL = ["image_readable", "aspect_ratio", "not_blank", "no_unwanted_text", "no_watermark"] as const;

function passQc(assetId: string, extra: QcReport["answers"] = []): QcReport {
  return {
    assetId,
    verdict: "pass",
    answers: [
      ...TECHNICAL.map((item) => ({
        item,
        mustPass: true,
        answer: "pass" as const,
        evidence: "Technical check passed.",
        source: "deterministic" as const,
      })),
      ...extra,
    ],
    reviewer: "qc-reviewer",
    sawGenerationPrompt: false,
    createdAt: new Date().toISOString(),
  };
}

function failNotVisibleQc(assetId: string): QcReport {
  return {
    assetId,
    verdict: "fail",
    answers: [
      ...TECHNICAL.map((item) => ({
        item,
        mustPass: true,
        answer: "pass" as const,
        evidence: "ok",
        source: "deterministic" as const,
      })),
      { item: "character_identity", mustPass: true, answer: "not_visible" as const, evidence: "Identity cannot be certified from this angle.", source: "visual" as const },
      { item: "requested_view_match", mustPass: true, answer: "pass" as const, evidence: "Back orientation matches.", source: "visual" as const },
    ],
    reviewer: "qc-reviewer",
    sawGenerationPrompt: false,
    createdAt: new Date().toISOString(),
  };
}

function deps(store: FileAssetStore, ledger?: ProviderCallBook) {
  return {
    store,
    ledger,
    catalog: ledger ? loadPricingCatalog() : undefined,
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
    semanticReviewer: async (request: { checklist: Parameters<typeof semanticItems>[0] }) => ({
      runtimeReady: true,
      instruction: "mock-independent-qc",
      answers: mockSemanticPassAnswers(semanticItems(request.checklist)),
    }),
  };
}

async function studioDecision(
  store: FileAssetStore,
  fixture: ProjectFixture,
  assetId: string,
  opts: {
    live?: boolean;
    onApproved?: NonNullable<Parameters<typeof startReviewServer>[0]["onApproved"]>;
    decision?: "approve" | "reject";
  } = {},
) {
  const started = await startReviewServer({
    store,
    projectId: fixture.projectId,
    project: fixture,
    port: 0,
    live: opts.live ?? false,
    onApproved: opts.onApproved,
    onStageAction: opts.onApproved
      ? async ({ characterCode }) => advancePipeline(deps(store), fixture, characterCode, { autoStartExpressions: true })
      : undefined,
  });
  try {
    const response = await fetch(new URL("/api/decisions", started.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        projectId: fixture.projectId,
        assetId,
        decision: opts.decision ?? "approve",
        reviewer: "harsha.studio",
        note: "Pre-generation verification Studio decision.",
      }),
    });
    return { status: response.status, body: (await response.json()) as Record<string, unknown>, url: started.url };
  } finally {
    await new Promise<void>((resolve) => started.server.close(() => resolve()));
  }
}

async function approvePassDesign(store: FileAssetStore, assetId: string) {
  const asset = store.getAsset(project.projectId, assetId);
  writeFileSync(
    join(store.projectDir(project.projectId), "assets", assetId, "qc-authoritative.json"),
    JSON.stringify(passQc(assetId), null, 2),
  );
  store.setApproval(project.projectId, assetId, { ...asset.approval, state: "pending" });
  const updated = store.listAssets(project.projectId).find((a) => a.assetId === assetId)!;
  writeFileSync(join(store.projectDir(project.projectId), "assets", assetId, "metadata.json"), JSON.stringify({ ...updated, qcStatus: "pass" }, null, 2));
  writeFileSync(
    join(store.projectDir(project.projectId), "manifest.json"),
    JSON.stringify({
      projectId: project.projectId,
      assets: store.listAssets(project.projectId).map((a) => (a.assetId === assetId ? { ...a, qcStatus: "pass" as const } : a)),
    }, null, 2),
  );
}

test("mocked design generation for Kavya and Arjun saves concepts without auto-selection", async () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "tll-pre-")));
  const toolset = deps(store);
  const kavya = await runCharacterDesign({ project, characterCode: "CHAR_KAVYA", candidateCount: 3, maxAttempts: 1 }, toolset);
  const arjun = await runCharacterDesign({ project, characterCode: "CHAR_ARJUN", candidateCount: 3, maxAttempts: 1 }, toolset);
  assert.equal(kavya.assets.length, 3);
  assert.equal(arjun.assets.length, 3);
  assert.equal(kavya.assets.every((a) => a.qcStatus === "pass"), true);
  assert.equal(arjun.assets.every((a) => a.qcStatus === "pass"), true);
  assert.equal(kavya.selected, undefined);
  assert.equal(selectedDesign(store, project.projectId, "CHAR_KAVYA"), undefined);
  assert.equal(selectedDesign(store, project.projectId, "CHAR_ARJUN"), undefined);
  assert.ok(selectedDesign(store, project.projectId, "CHAR_KAVYA", project));
  assert.ok(selectedDesign(store, project.projectId, "CHAR_ARJUN", project));
});

test("full mocked approval workflow: dual characters, G1, and expression stage policy", async () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "tll-pre-")));
  const toolset = deps(store);
  const kavyaDesigns = await runCharacterDesign({ project, characterCode: "CHAR_KAVYA", candidateCount: 3, maxAttempts: 1 }, toolset);
  const arjunDesigns = await runCharacterDesign({ project, characterCode: "CHAR_ARJUN", candidateCount: 3, maxAttempts: 1 }, toolset);
  const kavyaPick = kavyaDesigns.assets[1]!;
  const arjunPick = arjunDesigns.assets[0]!;

  const kavyaStudio = await studioDecision(store, project, kavyaPick.assetId, {
    live: true,
    onApproved: async (asset, fx) => advancePipeline(toolset, fx, asset.entityCode),
  });
  assert.equal(kavyaStudio.status, 200);
  assert.equal(store.listAssets(project.projectId).filter((a) => a.deliverableType === "character_reference_sheet" && a.entityCode === "CHAR_KAVYA").length, 4);
  assert.equal(store.listAssets(project.projectId).some((a) => a.deliverableType === "character_reference_sheet" && a.entityCode === "CHAR_ARJUN"), false);

  const kavyaRefs = store.listAssets(project.projectId).filter((a) => a.deliverableType === "character_reference_sheet" && a.entityCode === "CHAR_KAVYA");
  for (const view of kavyaRefs) {
    assert.equal(view.parentAssetId, kavyaPick.assetId);
    assert.ok(view.referenceAssetIds.includes(kavyaPick.assetId));
    assert.ok(view.sha256.length === 64);
    await approvePassDesign(store, view.assetId);
    const res = await studioDecision(store, project, view.assetId, {
      onApproved: async (asset, fx) => advancePipeline(toolset, fx, asset.entityCode),
    });
    assert.equal(res.status, 200, String(res.body.error));
  }
  assert.equal(characterReferenceGateComplete(store, project, "CHAR_KAVYA"), true);
  assert.equal(readG1(store, project.projectId), undefined);

  const arjunStudio = await studioDecision(store, project, arjunPick.assetId, {
    live: true,
    onApproved: async (asset, fx) => advancePipeline(toolset, fx, asset.entityCode),
  });
  assert.equal(arjunStudio.status, 200);
  const arjunRefs = store.listAssets(project.projectId).filter((a) => a.deliverableType === "character_reference_sheet" && a.entityCode === "CHAR_ARJUN");
  assert.equal(arjunRefs.length, 4);
  for (const view of arjunRefs) {
    await approvePassDesign(store, view.assetId);
    await studioDecision(store, project, view.assetId);
  }
  assert.equal(readG1(store, project.projectId), undefined);

  const beforeExpr = await advancePipeline(toolset, project, "CHAR_KAVYA");
  assert.equal(beforeExpr.stage, "expressions_eligible");
  assert.equal(beforeExpr.generated.length, 0);

  const started = await startReviewServer({
    store,
    projectId: project.projectId,
    project,
    port: 0,
    live: true,
    onStageAction: async ({ characterCode }) => advancePipeline(toolset, project, characterCode, { autoStartExpressions: true }),
  });
  try {
    const stageRes = await fetch(new URL("/api/stage-action", started.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ projectId: project.projectId, action: "generate_expressions", characterCode: "CHAR_KAVYA", reviewer: "harsha.studio" }),
    });
    assert.equal(stageRes.status, 200);
    const stageBody = (await stageRes.json()) as { advance?: { stage?: string; generated?: string[] } };
    assert.ok(stageBody.advance?.stage === "paused_for_expression_review" || stageBody.advance?.stage === "expressions");
    assert.ok((stageBody.advance?.generated?.length ?? 0) >= 1);
  } finally {
    await new Promise<void>((resolve) => started.server.close(() => resolve()));
  }
});

test("QC pass selects canonical design under g1_only without Studio approval", async () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "tll-pre-")));
  const toolset = deps(store);
  const design = (await runCharacterDesign({ project, characterCode: "CHAR_KAVYA", candidateCount: 1, maxAttempts: 1 }, toolset)).assets[0]!;
  assert.equal(design.qcStatus, "pass");
  assert.equal(qcQualifies(store, design), true);
  assert.equal(selectedDesign(store, project.projectId, "CHAR_KAVYA", project)?.assetId, design.assetId);
  const snap = reviewPacket(store, project.projectId, project).stageSnapshot;
  assert.equal(snap?.expressionsEligible, false);
});

test("unresolved not_visible reference cannot be Studio-approved", async () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "tll-pre-")));
  const toolset = deps(store);
  const design = (await runCharacterDesign({ project, characterCode: "CHAR_KAVYA", candidateCount: 1, maxAttempts: 1 }, toolset)).assets[0]!;
  await studioDecision(store, project, design.assetId, { live: true, onApproved: async (a, fx) => advancePipeline(toolset, fx, a.entityCode) });
  const ref = store.listAssets(project.projectId).find((a) => a.deliverableType === "character_reference_sheet" && a.view === "front")!;
  writeFileSync(join(store.projectDir(project.projectId), "assets", ref.assetId, "qc-authoritative.json"), JSON.stringify(failNotVisibleQc(ref.assetId), null, 2));
  const res = await studioDecision(store, project, ref.assetId);
  assert.equal(res.status, 409);
});

test("stale parent design invalidates selection; other character stays independent", async () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "tll-pre-")));
  const toolset = deps(store);
  const kavya = (await runCharacterDesign({ project, characterCode: "CHAR_KAVYA", candidateCount: 1, maxAttempts: 1 }, toolset)).assets[0]!;
  const arjun = (await runCharacterDesign({ project, characterCode: "CHAR_ARJUN", candidateCount: 1, maxAttempts: 1 }, toolset)).assets[0]!;
  await studioDecision(store, project, kavya.assetId);
  await studioDecision(store, project, arjun.assetId);
  assert.ok(selectedDesign(store, project.projectId, "CHAR_KAVYA", project));
  assert.ok(selectedDesign(store, project.projectId, "CHAR_ARJUN", project));
  store.setLineage(project.projectId, kavya.assetId, "stale");
  assert.equal(selectedDesign(store, project.projectId, "CHAR_KAVYA", project), undefined);
  assert.ok(selectedDesign(store, project.projectId, "CHAR_ARJUN", project));
  const advance = await advancePipeline(toolset, project, "CHAR_KAVYA");
  assert.equal(advance.stage, "waiting_for_design_selection");
});

test("lineage invalidation marks dependent reference views stale", async () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "tll-pre-")));
  const toolset = deps(store);
  const design = (await runCharacterDesign({ project, characterCode: "CHAR_KAVYA", candidateCount: 1, maxAttempts: 1 }, toolset)).assets[0]!;
  await studioDecision(store, project, design.assetId, { live: true, onApproved: async (a, fx) => advancePipeline(toolset, fx, a.entityCode) });
  const refs = store.listAssets(project.projectId).filter((a) => a.deliverableType === "character_reference_sheet" && a.entityCode === "CHAR_KAVYA");
  assert.equal(refs.length, 4);
  store.invalidateDependentsOf(project.projectId, [design.assetId]);
  for (const ref of refs) {
    assert.equal(store.getAsset(project.projectId, ref.assetId).lineage, "stale");
  }
});

test("Studio approval records channel, actor, timestamp; duplicate approve is refused", async () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "tll-pre-")));
  const design = (await runCharacterDesign({ project, characterCode: "CHAR_KAVYA", candidateCount: 1, maxAttempts: 1 }, deps(store))).assets[0]!;
  const first = await studioDecision(store, project, design.assetId);
  assert.equal(first.status, 200);
  const approved = store.getAsset(project.projectId, design.assetId);
  assert.equal(approved.approval.channel, "studio");
  assert.equal(approved.approval.by, "harsha.studio");
  assert.ok(approved.approval.at);
  const hashAtApproval = approved.sha256;
  const audits = store.readReviewAudit(project.projectId) as Array<{ assetId: string; reviewer: string; result: string }>;
  assert.ok(audits.some((e) => e.assetId === design.assetId && e.reviewer === "harsha.studio" && e.result === "applied"));
  const second = await studioDecision(store, project, design.assetId);
  assert.equal(second.status, 409);
  const newBytes = patternedPng(64, 80, 99);
  const imagePath = join(store.projectDir(project.projectId), "assets", design.assetId, "image.png");
  writeFileSync(imagePath, newBytes);
  const newHash = createHash("sha256").update(newBytes).digest("hex");
  assert.notEqual(newHash, hashAtApproval);
  assert.throws(
    () => recordReviewDecision(store, { projectId: project.projectId, assetId: design.assetId, decision: "approve", reviewer: "other" }),
    /already approved/,
  );
});

test("non-mock generation with ledger attaches provider call ids (no live API)", async () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "tll-pre-")));
  const book = ProviderCallBook.memory({ totalUsd: "10.00000000", maxCalls: 20, maxPerCallUsd: null });
  const provider = {
    id: "nano-banana" as const,
    modelId: "gemini-nano-banana-3",
    mock: false,
    async generate() {
      return { modelId: "gemini-nano-banana-3", mimeType: "image/png", bytes: patternedPng(), referenceAssetIds: [] as string[] };
    },
  };
  const result = await runCharacterDesign(
    { project, characterCode: "CHAR_KAVYA", candidateCount: 2, maxAttempts: 1 },
    { ...deps(store), provider, ledger: book, catalog: loadPricingCatalog() },
  );
  assert.equal(result.assets.length, 2);
  assert.equal(book.list().length, 2);
  assert.equal(result.assets.every((a) => a.providerCallId && book.get(a.providerCallId)), true);
  assert.equal(book.list().every((c) => c.finalCostUsd !== undefined || c.state === "needs_reconcile" || c.reservedCostUsd), true);
});

test("Studio page layout avoids horizontal overflow and surfaces stage blockers", async () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "tll-pre-")));
  await runCharacterDesign({ project, characterCode: "CHAR_KAVYA", candidateCount: 1, maxAttempts: 1 }, deps(store));
  const packet = reviewPacket(store, project.projectId, project);
  const html = renderReviewPage({
    projectId: project.projectId,
    concepts: packet.concepts,
    views: packet.views,
    expressionsBlocked: packet.expressionsBlocked,
    stageSnapshot: packet.stageSnapshot,
    live: true,
  });
  assert.match(html, /overflow-x: hidden/);
  assert.match(html, /grid-template-columns: repeat\(auto-fill, minmax\(260px, 1fr\)\)/);
  assert.match(html, /object-fit: contain/);
  assert.match(html, /Stage workflow/);
  assert.match(html, /Next:/);
  assert.ok(packet.stageSnapshot && packet.stageSnapshot.blockers.length > 0);
});

test("decision API returns refreshed stageSnapshot", async () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "tll-pre-")));
  const design = (await runCharacterDesign({ project, characterCode: "CHAR_KAVYA", candidateCount: 1, maxAttempts: 1 }, deps(store))).assets[0]!;
  const res = await studioDecision(store, project, design.assetId);
  assert.equal(res.status, 200);
  const snap = res.body.stageSnapshot as { characters?: Array<{ design?: { approved?: boolean } }> } | undefined;
  assert.equal(snap?.characters?.[0]?.design?.approved, true);
});