import assert from "node:assert/strict";
import test from "node:test";
import {
  requestedViewMatchEvidenceAcceptable,
  reviewerDeliveryFailureEvidence,
  validateSemanticEvidenceItem,
} from "../../src/qc/verdict-evidence.ts";

test("reviewer delivery failures are not acceptable not_visible", () => {
  assert.ok(reviewerDeliveryFailureEvidence("The frame did not render for me to view."));
  assert.ok(reviewerDeliveryFailureEvidence("Only base64 text was returned; images were not viewable."));
  const err = validateSemanticEvidenceItem(
    "character_identity",
    "not_visible",
    "The frame did not render for me to view.",
    true,
  );
  assert.ok(err?.includes("delivery"));
});

test("requested_view_match pass requires orientation evidence", () => {
  assert.ok(requestedViewMatchEvidenceAcceptable("pass", "Chest-up profile: nose points screen-right; side profile, not front."));
  assert.equal(requestedViewMatchEvidenceAcceptable("pass", "Looks fine overall."), false);
});

test("requested_view_match not_visible rejects delivery outage wording", () => {
  assert.equal(
    requestedViewMatchEvidenceAcceptable("not_visible", "The frame did not render for me to view."),
    false,
  );
  assert.ok(
    requestedViewMatchEvidenceAcceptable(
      "not_visible",
      "Back of head only; face is turned away so expression cannot be judged.",
    ),
  );
});