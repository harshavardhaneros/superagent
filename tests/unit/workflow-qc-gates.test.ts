import assert from "node:assert/strict";
import test from "node:test";
import { productionEligibility } from "../../src/qc/enforce.ts";
import { reviewerHostStatus } from "../../src/qc/reviewer-host.ts";
import { validateSemanticEvidenceItem } from "../../src/qc/verdict-evidence.ts";
import { verdictFrom } from "../../src/qc/review.ts";

test("semantic pass eligibility still off until calibration (mock)", () => {
  const e = productionEligibility({
    asset: { assetId: "a", sha256: "s", inputsHash: "i", lineage: "current", qcStatus: "pass", approval: { state: "pending" } },
    evaluation: {
      assetId: "a",
      sha256: "s",
      inputsHash: "i",
      packetId: "p",
      lineage: "current",
      verdict: "pass",
      semanticAvailable: true,
      semanticallySelectable: false,
      storedReviewer: "qc-reviewer",
      independentReviewer: "qc-reviewer",
      sawGenerationPrompt: false,
      approvalWritten: false,
    },
    requireHumanApproval: false,
  });
  assert.equal(e.productionEligible, false);
});

test("required not_visible yields fail (mock verdict logic)", () => {
  const v = verdictFrom([
    { mustPass: true, answer: "not_visible", confidence: 0.5 },
  ]);
  assert.equal(v, "fail");
});

test("delivery-failure evidence rejected (mock)", () => {
  const err = validateSemanticEvidenceItem("requested_expression_present", "not_visible", "did not render for me", true);
  assert.ok(err);
});

test("reviewer unavailable when Claude QC disabled (mock env)", () => {
  const status = reviewerHostStatus({ EROS_ALLOW_CLAUDE_CODE_QC: "0" });
  assert.equal(status.state, "reviewer_unavailable");
});