import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { patternedPng } from "../../src/image/png.ts";
import { buildImageChecklist } from "../../src/qc/checklist-v2.ts";
import { buildIndependentPacket, validateIndependentVerdict } from "../../src/qc/independent.ts";
import { assertPromptAbsent, getQcPacket, serializeReviewerRequest } from "../../src/qc/packet.ts";
import { buildReviewerPayload, reviewerHostStatus, serializeReviewerPayload } from "../../src/qc/reviewer-host.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { VisionReviewError } from "../../src/qc/vision.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/first-light-demo/project.json", "utf8")));
const secret = "SECRET GENERATION PROMPT THAT MUST NOT LEAK INTO THE PACKET BODY";

function packet() {
  const checklist = buildImageChecklist({
    deliverableType: "expression_set",
    project,
    entityCode: "MIRA",
    shotCode: "SC001_SH010",
    expressionId: "looking_down",
    references: [{ assetId: "ast_front", sha256: "a".repeat(64), role: "character_identity", approved: true, lineage: "current", deliverableType: "character_reference_sheet", view: "front" }],
  });
  return buildIndependentPacket({
    asset: { assetId: "ast_target", deliverableType: "expression_set", width: 64, height: 80, mimeType: "image/png", sha256: "b".repeat(64), inputsHash: "c".repeat(64), lineage: "current", revision: 1 },
    references: [{ assetId: "ast_front", sha256: "a".repeat(64), role: "character_identity", approved: true, lineage: "current", deliverableType: "character_reference_sheet", view: "front" }],
    checklist,
    technical: [{ item: "image_readable", measured: "64x80", expected: "readable", result: "pass", evidence: "Decoded 64x80 image/png." }],
    images: [{ label: "generated-expression_set", mimeType: "image/png" }],
  });
}

test("the reviewer payload carries image bytes and rejects a nested prompt", () => {
  const built = packet();
  const target = patternedPng();
  const reference = patternedPng(40, 50, 2);
  const payload = buildReviewerPayload({ packet: built, images: [
    { role: "target", label: "looking_down", assetId: "ast_target", mimeType: "image/png", bytes: target },
    { role: "reference", label: "front", assetId: "ast_front", mimeType: "image/png", bytes: reference },
  ], forbiddenText: secret });
  const serialized = serializeReviewerPayload(payload);
  assert.equal(serialized.includes(secret), false);
  assert.equal(serialized.includes(String(target.length)), true);
  assert.equal(payload.images[0]!.bytes.equals(target), true);
  assert.throws(() => assertPromptAbsent({ notes: { hidden: { promptText: secret } } }, secret), VisionReviewError);
});

test("a changed reference changes the packet id and an unavailable host cannot pass", () => {
  const first = packet();
  const second = buildIndependentPacket({
    asset: { assetId: "ast_target", deliverableType: "expression_set", width: 64, height: 80, mimeType: "image/png", sha256: "b".repeat(64), inputsHash: "c".repeat(64), lineage: "current", revision: 1 },
    references: [{ assetId: "ast_front", sha256: "d".repeat(64), role: "character_identity", approved: true, lineage: "current", deliverableType: "character_reference_sheet", view: "front" }],
    checklist: first.checklist,
    technical: first.technical,
    images: first.images,
  });
  assert.notEqual(first.packetId, second.packetId);
  const host = reviewerHostStatus();
  assert.equal(host.state, "reviewer_unavailable");
  assert.equal(host.paid, false);
  assert.equal(host.gpu, false);
  const answers = first.checklist.filter((item) => item.checkable).map((item) => ({
    item: item.item,
    mustPass: item.mustPass,
    answer: "not_visible" as const,
    confidence: 0,
    evidence: "No image-understanding reviewer is connected, so this semantic check was not judged from the picture.",
  }));
  const accepted = validateIndependentVerdict({
    packet: first,
    verdict: { level: "image_asset", targetId: first.targetId, packetId: first.packetId, reviewer: "qc-reviewer", verdict: "fail", answers },
    current: { sha256: first.asset.sha256, inputsHash: first.asset.inputsHash, lineage: "current" },
  });
  assert.equal(accepted.verdict, "fail");
  assert.equal(accepted.approvalWritten, false);
  const looking = buildImageChecklist({
    deliverableType: "expression_set",
    project,
    entityCode: "MIRA",
    shotCode: "SC001_SH010",
    expressionId: "looking_down",
    references: [],
  });
  const match = looking.find((item) => item.item === "expression_match");
  assert.ok(match);
  assert.match(match?.expected ?? "", /looks down|eyeline/i);
  assert.equal(looking.find((item) => item.item === "head_direction")?.mustPass, false);
});

test("getQcPacket serializes image bytes and refuses the generation prompt", () => {
  const request = getQcPacket({
    checklist: [{ item: "identity_matches_reference", mustPass: true, kind: "identity" }],
    images: [{ label: "generated-expression", mimeType: "image/png", bytes: patternedPng() }],
    technicalResults: [],
    targetCriteria: ["own-left mole"],
  });
  const body = serializeReviewerRequest(request);
  assert.equal(body.includes(secret), false);
  assert.ok(request.images.some((image) => image.bytes.length > 0));
  assert.throws(() => getQcPacket({
    checklist: [{ item: "identity_matches_reference", mustPass: true, kind: "identity" }],
    images: [{ label: "generated-expression", mimeType: "image/png", bytes: patternedPng() }],
    technicalResults: [],
    targetCriteria: [],
    extra: { wrapper: { promptText: secret } },
    generationPrompt: secret,
  }), VisionReviewError);
});
