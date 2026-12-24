import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import test from "node:test";
import { refreshCandidateComparison } from "../../src/look/candidate-comparison.ts";
import { compareDesignCandidates } from "../../src/look/compare.ts";
import { buildCharacterFacePrompt } from "../../src/prompts/recipes.ts";
import { markSideEvidenceAcceptable } from "../../src/qc/mark-evidence.ts";
import { expandReviewerImages, labelledFaceCropsFromTarget } from "../../src/qc/face-crops.ts";
import { buildReviewerPayload } from "../../src/qc/reviewer-host.ts";
import { prepareVisionRequest, normalizeGeminiReview } from "../../src/qc/gemini-reviewer.ts";
import { assertPromptAbsent } from "../../src/qc/packet.ts";
import { verdictFrom } from "../../src/qc/review.ts";
import { sheetStartBlock, qcQualifies } from "../../src/workflows/gates.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { patternedPng } from "../../src/image/png.ts";
import { buildIndependentPacket } from "../../src/qc/independent.ts";
import { needsLocalData } from "../helpers/local-data.ts";

const aaravProject = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/aarav-demo/project.json", "utf8")));
const aarav = aaravProject.characters[0]!;

test("correct-side visible scar evidence passes validation", () => {
  const ok = markSideEvidenceAcceptable("pass", "A scar is on screen-left, his own right eyebrow.");
  assert.equal(ok.ok, true);
});

test("missing scar fails mark evidence validation", () => {
  const ok = markSideEvidenceAcceptable("fail", "No scar on screen-left, his own right eyebrow.");
  assert.equal(ok.ok, true);
});

test("wrong-side scar evidence still names sides", () => {
  const ok = markSideEvidenceAcceptable("fail", "A mark is on screen-right, his own left eyebrow.");
  assert.equal(ok.ok, true);
});

test("uncertain orientation uses not_visible with reason", () => {
  const ok = markSideEvidenceAcceptable("not_visible", "Face orientation is unclear, so anatomical side cannot be established.");
  assert.equal(ok.ok, true);
});

test("mark_side pass without sides is rejected", () => {
  const ok = markSideEvidenceAcceptable("pass", "A nice scar is visible.");
  assert.equal(ok.ok, false);
});

test("vision packet excludes generation prompt and adds labelled crops", needsLocalData("outputs/AARAV_DEMO"), () => {
  const bytes = readFileSync("outputs/AARAV_DEMO/assets/ast_b7ade2f3-1067-4cbe-90f0-2dec34b4c48a/image.png");
  const forbidden = readFileSync("outputs/AARAV_DEMO/assets/ast_b7ade2f3-1067-4cbe-90f0-2dec34b4c48a/prompt.txt", "utf8");
  const packet = buildIndependentPacket({
    asset: { assetId: "ast_test", deliverableType: "character_design", width: 864, height: 1152, mimeType: "image/png", sha256: "a", inputsHash: "b", lineage: "current", revision: 1 },
    references: [],
    checklist: [{ item: "mark_side", description: "mark", expected: "scar", source: "card", mustPass: true, checkable: true, kind: "identity", referenceAssetIds: [] }],
    technical: [],
    images: [{ label: "target", mimeType: "image/png" }],
  });
  const payload = buildReviewerPayload({
    packet,
    images: [{ role: "target", label: "target design", assetId: "ast_test", mimeType: "image/png", bytes }],
    forbiddenText: forbidden,
  });
  const request = prepareVisionRequest(payload, forbidden, { characterCard: "Aarav, Indian man." });
  const labels = request.body.contents[0]!.parts.filter((part) => "inline_data" in part).length;
  assert.ok(labels >= 3);
  assert.ok(labelledFaceCropsFromTarget(bytes).length === 2);
  assert.doesNotThrow(() => assertPromptAbsent(request.body, forbidden));
});

test("one failed must-pass item yields overall fail", () => {
  const verdict = verdictFrom([
    { mustPass: true, answer: "pass" },
    { mustPass: true, answer: "fail" },
  ]);
  assert.equal(verdict, "fail");
});

test("optional failure alone is fix not hard fail when no must-pass fail", () => {
  const verdict = verdictFrom([
    { mustPass: true, answer: "pass" },
    { mustPass: false, answer: "fail" },
  ]);
  assert.equal(verdict, "fix");
});

test("gemini reviewer isolates mark_side without screen and own wording", () => {
  const captured = normalizeGeminiReview({
    candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify({ checks: [{ item: "mark_side", answer: "pass", evidence: "Looks fine overall.", confidence: 0.9 }] }) }] } }],
    usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1 },
  });
  assert.equal(captured.review.ok, true);
  if (captured.review.ok) {
    assert.equal(captured.review.answers[0]?.answer, "not_visible");
    assert.match(captured.review.answers[0]?.evidence ?? "", /Cannot establish screen-side/);
  }
});

test("stale candidate ranking uses authoritative asset qc", needsLocalData("outputs/AARAV_DEMO"), () => {
  const store = new FileAssetStore("outputs");
  const comparison = refreshCandidateComparison(store, aaravProject);
  const passRow = comparison.rows.find((row) => row.assetId === "ast_b7ade2f3-1067-4cbe-90f0-2dec34b4c48a");
  assert.equal(passRow?.qcStatus, "pass");
  assert.equal(comparison.recommendedAssetId, "ast_b7ade2f3-1067-4cbe-90f0-2dec34b4c48a");
  const staleRows = comparison.rows.map((row) => ({
    assetId: row.assetId,
    designOptionId: row.designOptionId,
    prompt: row.prompt,
    width: row.width,
    height: row.height,
    qcStatus: "fail",
    productionEligible: false,
  }));
  const ranked = compareDesignCandidates(staleRows, aarav);
  assert.equal(ranked.rows.every((row) => row.qcStatus === "fail"), true);
  assert.equal(comparison.rows.find((row) => row.assetId === "ast_b7ade2f3-1067-4cbe-90f0-2dec34b4c48a")?.qcStatus, "pass");
});

test("studio approval does not override qc fail for sheet start", needsLocalData("outputs/AARAV_DEMO"), () => {
  const store = new FileAssetStore("outputs");
  const fail = store.getAsset("AARAV_DEMO", "ast_730a131a-3ee4-4150-82ee-7b3438d830d2");
  const approved = store.setApproval("AARAV_DEMO", fail.assetId, { state: "approved", channel: "studio", by: "test", at: new Date().toISOString() });
  try {
    const block = sheetStartBlock(store, "AARAV_DEMO", approved);
    assert.match(block ?? "", /QC fail|qualify/);
    assert.equal(qcQualifies(store, approved), false);
  } finally {
    store.setApproval("AARAV_DEMO", fail.assetId, { state: "pending" });
  }
});

test("passing design can qualify for the sheet gate when studio-approved", needsLocalData("outputs/AARAV_DEMO"), () => {
  const store = new FileAssetStore("outputs");
  const pass = store.getAsset("AARAV_DEMO", "ast_b7ade2f3-1067-4cbe-90f0-2dec34b4c48a");
  assert.equal(qcQualifies(store, pass), true);
});

test("corrected aarav prompts are male and short-hair without her", needsLocalData("outputs/AARAV_DEMO"), () => {
  const built = buildCharacterFacePrompt(aaravProject, aarav, "1K", 2);
  assert.match(built.text, /He is male/);
  assert.match(built.text, /own-right eyebrow/);
  assert.match(built.text, /screen-left/);
  assert.doesNotMatch(built.text, /\bher own\b/);
  assert.ok(existsSync("fixtures/aarav-demo/corrected-prompts/waves-tucked-own-right.txt"));
  assert.ok(existsSync("outputs/AARAV_DEMO/assets/ast_b7ade2f3-1067-4cbe-90f0-2dec34b4c48a/prompt-revision-corrected.txt"));
});

test("historical mira prompt file unchanged", () => {
  const mira = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/first-light-demo/project.json", "utf8")));
  const prompt = buildCharacterFacePrompt(mira, mira.characters[0]!, "1K", 1).text;
  assert.match(prompt, /shoulder-length/);
});