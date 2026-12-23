import assert from "node:assert/strict";
import test from "node:test";
import { assertOpusResolvedModel, requestedOpusModel } from "../../src/qc/claude-code/opus-model.ts";

test("requested opus model rejects non-opus identifiers", () => {
  assert.equal(requestedOpusModel({ EROS_CLAUDE_QC_MODEL: "claude-opus-5-5" }), "claude-opus-5-5");
  assert.throws(() => requestedOpusModel({ EROS_CLAUDE_QC_MODEL: "claude-sonnet-4-20250514" }));
});

test("assertOpusResolvedModel refuses silent fallback", () => {
  assert.throws(() => assertOpusResolvedModel("claude-sonnet-4-20250514", "claude-opus-5-5"));
  assert.doesNotThrow(() => assertOpusResolvedModel("claude-opus-5-5", "claude-opus-5-5"));
});