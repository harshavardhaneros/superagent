import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { patternedPng } from "../../src/image/png.ts";
import { MockNanoBanana } from "../../src/providers/nano-banana.ts";
import { renderReviewPage } from "../../src/review/page.ts";
import { recordReviewDecision, ReviewRefusal, reviewPacket } from "../../src/review/decisions.ts";
import { startReviewServer } from "../../src/review/server.ts";
import { projectFixtureSchema, type QcReport } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { runExpressions, runReferenceSheet } from "../../src/workflows/run.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/first-light-demo/project.json", "utf8")));

function qc(): QcReport {
  return { assetId: "pending", verdict: "needs_person", answers: [], reviewer: "image-qc-reviewer", sawGenerationPrompt: false, createdAt: new Date().toISOString() };
}

function saveConcept(store: FileAssetStore, designOptionId: string) {
  return store.saveAsset({
    projectId: project.projectId,
    deliverableType: "character_design",
    entityCode: "MIRA",
    promptVersion: "1.1.0",
    recipeId: "character_face",
    modelId: "gemini-nano-banana-3",
    referenceAssetIds: [],
    width: 96,
    height: 128,
    mimeType: "image/png",
    bytes: patternedPng(),
    inputsHash: designOptionId,
    qcStatus: "needs_person",
    revision: 1,
    promptText: "test prompt",
    designOptionId,
    providerCallId: `call_${designOptionId}`,
  }, qc(), "test");
}

test("the review page shows the three concepts and does not pre-approve the recommendation", () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "eros-review-")));
  const first = saveConcept(store, "off-centre-part");
  const second = saveConcept(store, "waves-tucked-own-right");
  const third = saveConcept(store, "looser-wave-ends");
  writeFileSync(join(store.projectDir(project.projectId), "candidate-comparison.json"), JSON.stringify({ recommendedAssetId: second.assetId, authority: "human" }));
  const packet = reviewPacket(store, project.projectId);
  assert.equal(packet.concepts.length, 3);
  assert.deepEqual(
    packet.concepts.map((card) => card.assetId).sort(),
    [first.assetId, second.assetId, third.assetId].sort(),
  );
  assert.equal(packet.concepts.find((card) => card.recommendation === "recommended")?.assetId, second.assetId);
  assert.equal(packet.concepts.every((card) => card.approval === "pending"), true);
  const html = renderReviewPage({ projectId: project.projectId, concepts: packet.concepts, views: packet.views, expressionsBlocked: packet.expressionsBlocked });
  assert.match(html, /not EROS Studio/);
  assert.match(html, new RegExp(first.assetId));
  assert.match(html, new RegExp(second.assetId));
  assert.match(html, new RegExp(third.assetId));
  assert.match(html, /needs_person/);
  assert.match(html, /Expressions stay blocked/);
  assert.equal(html.includes("checked"), false);
});

test("approval, rejection, revision, duplicates, and stale assets are audited", () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "eros-review-")));
  const first = saveConcept(store, "off-centre-part");
  const second = saveConcept(store, "waves-tucked-own-right");
  const approved = recordReviewDecision(store, { projectId: project.projectId, assetId: first.assetId, decision: "approve", reviewer: "Asha" });
  assert.equal(approved.asset.approval.state, "approved");
  assert.equal(approved.asset.approval.by, "Asha");
  assert.equal(store.getAsset(project.projectId, first.assetId).approval.state, "approved");
  assert.throws(() => recordReviewDecision(store, { projectId: project.projectId, assetId: first.assetId, decision: "approve", reviewer: "Asha" }), ReviewRefusal);
  assert.throws(() => recordReviewDecision(store, { projectId: project.projectId, assetId: second.assetId, decision: "approve", reviewer: "Asha" }), /already the approved concept/);
  const revision = recordReviewDecision(store, { projectId: project.projectId, assetId: second.assetId, decision: "revision_requested", reviewer: "Asha", note: "Soften the hair only." });
  assert.equal(revision.asset.approval.state, "pending");
  assert.match(revision.asset.approval.note ?? "", /Soften the hair/);
  const rejected = recordReviewDecision(store, { projectId: project.projectId, assetId: second.assetId, decision: "reject", reviewer: "Asha", note: "The second mark is wrong." });
  assert.equal(rejected.asset.approval.state, "rejected");
  store.setLineage(project.projectId, first.assetId, "stale");
  assert.throws(() => recordReviewDecision(store, { projectId: project.projectId, assetId: first.assetId, decision: "approve", reviewer: "Asha" }), /stale/);
  assert.throws(() => recordReviewDecision(store, { projectId: project.projectId, assetId: "ast_missing", decision: "approve", reviewer: "Asha" }), /not found/);
  const audit = store.readReviewAudit(project.projectId) as Array<{ result: string; reviewer: string }>;
  assert.equal(audit.length >= 5, true);
  assert.equal(audit.every((event) => event.reviewer === "Asha"), true);
  assert.equal(audit.some((event) => event.result === "refused"), true);
});

test("downstream generation rejects a pending, rejected, or stale concept", async () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "eros-review-")));
  const concept = saveConcept(store, "off-centre-part");
  const tools = { store, provider: new MockNanoBanana("gemini-nano-banana-3"), imageSize: "1K" as const };
  const pending = await runReferenceSheet({ project, characterCode: "MIRA", identityAssetId: concept.assetId }, tools);
  assert.equal(pending.status, "blocked");
  recordReviewDecision(store, { projectId: project.projectId, assetId: concept.assetId, decision: "reject", reviewer: "Asha", note: "Not this face." });
  const rejected = await runReferenceSheet({ project, characterCode: "MIRA", identityAssetId: concept.assetId }, tools);
  assert.equal(rejected.status, "blocked");
  assert.match(rejected.message, /rejected/);
  store.setApproval(project.projectId, concept.assetId, { state: "approved", by: "Asha", at: new Date().toISOString() });
  store.setLineage(project.projectId, concept.assetId, "stale");
  const stale = await runReferenceSheet({ project, characterCode: "MIRA", identityAssetId: concept.assetId }, tools);
  assert.equal(stale.status, "blocked");
  assert.match(stale.message, /stale/);
  const expressions = await runExpressions({ project, characterCode: "MIRA" }, tools);
  assert.equal(expressions.status, "blocked");
  assert.equal(tools.provider.calls.length, 0);
});

test("the review server persists a decision and refuses to generate views", async () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "eros-review-")));
  const concept = saveConcept(store, "off-centre-part");
  const started = await startReviewServer({ store, projectId: project.projectId, port: 0 });
  try {
    const page = await fetch(started.url);
    const html = await page.text();
    assert.match(html, new RegExp(concept.assetId));
    const generated = await fetch(new URL("/api/views/generate", started.url), { method: "POST" });
    assert.equal(generated.status, 409);
    const decision = await fetch(new URL("/api/decisions", started.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ assetId: concept.assetId, decision: "approve", reviewer: "Asha" }),
    });
    assert.equal(decision.status, 200);
    assert.equal(store.getAsset(project.projectId, concept.assetId).approval.state, "approved");
    const again = await fetch(`${started.url}?saved=${concept.assetId}`);
    assert.match(await again.text(), /Approved by Asha/);
    const duplicate = await fetch(new URL("/api/decisions", started.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ assetId: concept.assetId, decision: "approve", reviewer: "Asha" }),
    });
    assert.equal(duplicate.status, 409);
  } finally {
    await new Promise((resolve) => started.server.close(resolve));
  }
});
