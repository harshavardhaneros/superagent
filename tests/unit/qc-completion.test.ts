import assert from "node:assert/strict";
import test from "node:test";
import { encodeRgbPng } from "../../src/image/png.ts";
import { scoreSeededReview, SEEDED_FLAW_CATEGORIES } from "../../src/qc/calibration.ts";
import { measureImage } from "../../src/qc/review.ts";
import { controlledRepairStep } from "../../src/qc/repair.ts";
import { technicalChecks } from "../../src/qc/technical-v2.ts";

test("decoded images report Lab and temperature without claiming scene-key compliance", () => {
  const bytes = encodeRgbPng(32, 40, (x, y) => [180 + (x % 5), 90, 50 + (y % 4)]);
  const measured = measureImage(bytes, "image/png");
  assert.ok(measured.colour?.lab);
  assert.equal(measured.colour?.colourTemperature, "warm");
  const checks = technicalChecks({ measured, aspectRatio: "4:5", sceneMean: null });
  const colour = checks.find((item) => item.item === "colour_match");
  assert.equal(colour?.result, "unavailable");
  assert.match(String(colour?.evidence), /Lab/);
  assert.match(String(colour?.evidence), /not claimed/);
});

test("the repair ladder names each step and does not spend without authorization", () => {
  const base = {
    verdict: "fail" as const,
    completedAttempts: 1,
    maxAttempts: 4,
    sameRequestRepeated: true,
    promptRevised: true,
    responseLost: false,
    alternativeModelConfigured: false,
  };
  const stopped = controlledRepairStep({ ...base, editConfigured: false });
  assert.equal(stopped.action, "targeted_edit");
  assert.equal(stopped.callProvider, false);
  const edit = controlledRepairStep({ ...base, editConfigured: true, executionAuthorized: false });
  assert.equal(edit.action, "targeted_edit");
  assert.equal(edit.callProvider, false);
  const other = controlledRepairStep({
    ...base,
    editConfigured: true,
    editAttempted: true,
    alternativeModelConfigured: true,
    executionAuthorized: false,
  });
  assert.equal(other.action, "alternative_model");
  assert.equal(other.callProvider, false);
});

test("seeded-flaw rates stay uncalculated until a real reviewer answers", () => {
  assert.deepEqual([...SEEDED_FLAW_CATEGORIES], ["mirrored_mark", "wrong_costume", "older_child", "extra_person", "unwanted_text"]);
  const blocked = scoreSeededReview({ reviewerExecuted: false, model: null, cases: [] });
  assert.equal(blocked.detectionRate, null);
  assert.equal(blocked.targetMet, false);
  assert.match(blocked.blocker ?? "", /not calculated/);
  const scored = scoreSeededReview({
    reviewerExecuted: true,
    model: "example-vision",
    cases: [
      { category: "mirrored_mark", kind: "seeded", answer: "fail" },
      { category: "clean", kind: "clean", answer: "pass" },
    ],
  });
  assert.equal(scored.detectionRate, 1);
  assert.equal(scored.falseFailureRate, 0);
  assert.equal(scored.targetMet, true);
});
