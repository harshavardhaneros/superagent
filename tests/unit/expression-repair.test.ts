import assert from "node:assert/strict";
import test from "node:test";
import { expressionRepairJob, loadPricingCatalog } from "../../src/qc/repair-brief.ts";

const catalog = loadPricingCatalog();

test("a QC pass is not given a repair and a failure is not submitted", () => {
  const passing = expressionRepairJob({
    assetId: "ast_pass",
    expression: "looking_down",
    verdict: "pass",
    approval: "pending",
    answers: [{ item: "gaze_direction", answer: "pass", evidence: "Gaze is directed downwards." }],
    catalog,
  });
  assert.equal(passing, null);
  const failed = expressionRepairJob({
    assetId: "ast_fail",
    expression: "neutral",
    verdict: "fail",
    approval: "pending",
    answers: [{ item: "gaze_direction", answer: "fail", evidence: "Subject looks forward at the camera, not down at a phone." }],
    catalog,
  });
  assert.ok(failed);
  assert.equal(failed?.submitted, false);
  assert.equal(failed?.replacesAsset, false);
  assert.equal(failed?.executionAuthorized, false);
  assert.equal(failed?.plan.callProvider, false);
  assert.equal(failed?.targetedEdit.available, false);
  assert.equal(failed?.alternativeModel.configured, false);
  assert.match(failed?.correction ?? "", /gaze_direction/);
  assert.match(failed?.correction ?? "", /not down at a phone/);
  assert.equal(failed?.estimate.estimatedUsd, "0.04032000");
});
