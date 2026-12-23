import assert from "node:assert/strict";
import test from "node:test";
import { buildGalleryFailReasons, galleryBorderClass } from "../../src/review/tll-gallery-verdict.ts";

test("semantic pass + technical fail explains overall fail", () => {
  const { failReasons, verdictNote } = buildGalleryFailReasons({
    verdict: "fail",
    workflowState: "clear",
    answers: [{ item: "character_identity", answer: "pass", evidence: "ok" }],
    technical: [{ item: "no_watermark", result: "fail", evidence: "corner mark" }],
  });
  assert.ok(failReasons.some((r) => r.includes("no_watermark")));
  assert.ok(verdictNote?.includes("technical"));
});

test("needs_person workflow explains not G1", () => {
  const { qcUncertaintyNote } = buildGalleryFailReasons({
    verdict: "fail",
    workflowState: "needs_person",
    answers: [{ item: "identifying_marks_own_side", answer: "not_visible", evidence: "scar unclear" }],
    technical: [],
  });
  assert.ok(qcUncertaintyNote?.includes("not G1"));
});

test("border classes", () => {
  assert.equal(galleryBorderClass("pass", "clear"), "pass");
  assert.equal(galleryBorderClass("fail", "clear"), "fail");
  assert.equal(galleryBorderClass("pass", "needs_person"), "pass");
  assert.equal(galleryBorderClass(null, "needs_person"), "warn");
});