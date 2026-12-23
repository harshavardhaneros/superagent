import assert from "node:assert/strict";
import test from "node:test";
import { buildImageChecklist } from "../../src/qc/checklist-v2.ts";
import { assessStoredImage } from "../../src/qc/enforce.ts";
import { validateIndependentVerdict, buildIndependentPacket } from "../../src/qc/independent.ts";
import { notVisibleEvidenceAcceptable } from "../../src/qc/not-visible-evidence.ts";
import { answersForVerdictLogic, answerIsSemanticPlaceholder, SEMANTIC_UNAVAILABLE_EVIDENCE } from "../../src/qc/observation-state.ts";
import { verdictFrom } from "../../src/qc/review.ts";
import { VisionReviewError } from "../../src/qc/vision.ts";
import { prepareVisionRequest } from "../../src/qc/gemini-reviewer.ts";
import { buildReviewerPayload } from "../../src/qc/reviewer-host.ts";
import { patternedPng } from "../../src/image/png.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { technicalChecks } from "../../src/qc/technical-v2.ts";
import { measureImage } from "../../src/qc/review.ts";
import { readFileSync } from "node:fs";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/aarav-demo/project.json", "utf8")));
const parentRef = {
  assetId: "ast_parent",
  sha256: "a".repeat(64),
  role: "character_identity",
  approved: true,
  lineage: "current" as const,
  deliverableType: "character_design",
};

function referenceChecklist(view: string) {
  return buildImageChecklist({
    deliverableType: "character_reference_sheet",
    project,
    entityCode: "AARAV",
    referenceView: view,
    references: [parentRef],
  });
}

test("back view reference v1 omits face-only identity micro-items", () => {
  const cl = referenceChecklist("back");
  assert.equal(cl.find((i) => i.item === "mark_side"), undefined);
  assert.equal(cl.find((i) => i.item === "eye_colour"), undefined);
  assert.ok(cl.some((i) => i.item === "requested_view_match" && /back/i.test(i.expected)));
});

test("single reference view QC does not include four-view consistency row", () => {
  const cl = referenceChecklist("front");
  assert.equal(cl.find((i) => i.item === "view_consistency"), undefined);
});

test("three-quarter view requires requested_view_match orientation", () => {
  assert.ok(referenceChecklist("three_quarter").some((i) => i.item === "requested_view_match" && /three-quarter/i.test(i.expected)));
});

test("semantic placeholders are excluded from verdict logic when vision did not run", () => {
  const answers = [
    { item: "not_blank", mustPass: true, answer: "pass" as const, evidence: "ok", confidence: 1 },
    { item: "mark_side", mustPass: true, answer: "not_visible" as const, evidence: `${SEMANTIC_UNAVAILABLE_EVIDENCE}, so this semantic check was not judged from the picture.`, confidence: 0 },
  ];
  const technical = new Set(["not_blank", "image_readable", "aspect_ratio", "no_unwanted_text", "no_watermark"]);
  const eligible = answersForVerdictLogic(answers, false, technical);
  assert.equal(eligible.length, 1);
  assert.equal(verdictFrom(eligible), "pass");
});

test("not_visible requires explanatory evidence", () => {
  assert.equal(notVisibleEvidenceAcceptable("bad"), false);
  assert.equal(notVisibleEvidenceAcceptable("The own-right eyebrow is outside the frame; profile shows screen-right only."), true);
});

test("not_visible is not treated as pass in verdict", () => {
  assert.equal(verdictFrom([{ mustPass: true, answer: "not_visible" }]), "fail");
});

test("malformed not_visible evidence fails validator", () => {
  const bytes = patternedPng();
  const measured = measureImage(bytes, "image/png");
  const technical = technicalChecks({ measured, aspectRatio: "3:4", sceneMean: null });
  const checklist = referenceChecklist("front");
  const packet = buildIndependentPacket({
    asset: {
      assetId: "ast_x",
      deliverableType: "character_reference_sheet",
      width: 64,
      height: 80,
      mimeType: "image/png",
      sha256: "b".repeat(64),
      inputsHash: "c".repeat(64),
      lineage: "current",
      revision: 1,
    },
    references: [{ ...parentRef, sha256: "a".repeat(64) }],
    checklist,
    technical,
    images: [{ label: "reference-view-front-full", mimeType: "image/png" }],
  });
  packet.semanticAvailable = true;
  packet.semanticStatus = "available";
  assert.throws(() => validateIndependentVerdict({
    packet,
    current: { sha256: packet.asset.sha256, inputsHash: packet.asset.inputsHash, lineage: "current" },
    verdict: {
      level: "image_asset",
      targetId: packet.targetId,
      packetId: packet.packetId,
      reviewer: "qc-reviewer",
      verdict: "fail",
      answers: checklist.filter((e) => e.checkable).map((spec) => ({
        item: spec.item,
        mustPass: spec.mustPass,
        answer: spec.item === "character_identity" ? "not_visible" as const : "pass" as const,
        confidence: 0.9,
        evidence: spec.item === "character_identity" ? "unclear" : "Technical and visible checks pass on labelled full-frame image.",
      })),
    },
  }), VisionReviewError);
});

test("vision request labels each image before bytes", () => {
  const bytes = patternedPng();
  const checklist = referenceChecklist("front");
  const measured = measureImage(bytes, "image/png");
  const technical = technicalChecks({ measured, aspectRatio: "3:4", sceneMean: null });
  const packet = buildIndependentPacket({
    asset: {
      assetId: "ast_x",
      deliverableType: "character_reference_sheet",
      width: 64,
      height: 80,
      mimeType: "image/png",
      sha256: "b".repeat(64),
      inputsHash: "c".repeat(64),
      lineage: "current",
      revision: 1,
    },
    references: [{ ...parentRef, sha256: "a".repeat(64) }],
    checklist,
    technical,
    images: [{ label: "reference-view-front-full", mimeType: "image/png" }],
  });
  const payload = buildReviewerPayload({
    packet,
    forbiddenText: "",
    images: [{ role: "target", label: "front reference (full frame)", assetId: "ast_x", mimeType: "image/png", bytes }],
  });
  const req = prepareVisionRequest(payload, "", { referenceView: "front" });
  const parts = req.body.contents[0]!.parts;
  assert.ok(parts.some((p) => "text" in p && String(p.text).includes("Image 1:")));
});

test("assess without semantic runtime does not fail verdict solely on placeholder not_visible", () => {
  const assessed = assessStoredImage({
    asset: {
      assetId: "ast_test",
      projectId: "AARAV_DEMO",
      deliverableType: "character_reference_sheet",
      entityCode: "AARAV",
      promptVersion: "1.2.0",
      recipeId: "character_reference_sheet",
      modelId: "x",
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
    references: [parentRef],
    generationPrompt: "absence-check-only",
    semanticRuntimeReady: false,
  });
  assert.equal(assessed.report.workflowState, "clear");
  const placeholders = assessed.report.answers.filter((a) => answerIsSemanticPlaceholder(a.evidence));
  assert.ok(placeholders.length > 0);
});

test("Meera design checklist keeps character_traits_and_marks checkable when four views attached", () => {
  const refs = ["front", "three_quarter", "back", "profile"].map((view, i) => ({
    assetId: `ast_${i}`,
    sha256: `${i}`.repeat(64),
    role: "character_identity",
    approved: true,
    lineage: "current" as const,
    deliverableType: "character_reference_sheet",
    view,
  }));
  const cl = buildImageChecklist({
    deliverableType: "character_design",
    project: projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/meera-demo/project.json", "utf8"))),
    entityCode: "MEERA",
    references: refs,
  });
  const id = cl.find((i) => i.item === "character_traits_and_marks");
  assert.equal(id?.checkable, true);
});