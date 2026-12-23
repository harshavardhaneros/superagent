import assert from "node:assert/strict";
import test from "node:test";
import { BudgetRejected, ProviderCallBook } from "../../src/cost/ledger.ts";
import { quoteImageCall } from "../../src/cost/pricing.ts";
import { loadPricingCatalog } from "../../src/qc/repair-brief.ts";
import { authorizeExplicitRequest } from "../../src/qc/repair.ts";

test("a second repair cannot be reserved when one call slot remains", async () => {
  const book = ProviderCallBook.memory({ totalUsd: "5.00000000", maxCalls: 1, maxPerCallUsd: null });
  const quote = quoteImageCall({ catalog: loadPricingCatalog(), modelId: "gemini-nano-banana-3", imageSize: "1K", referenceImageCount: 4 });
  assert.equal(quote.reserveUsd, "0.04838400");
  await book.reserve({
    projectId: "FIRST_LIGHT_DEMO",
    workflowName: "expression_repair",
    workflowStep: "expression_repair",
    characterId: "MIRA",
    modelId: "gemini-nano-banana-3",
    targetKind: "expression",
    targetId: "neutral",
    attemptNo: 12,
    promptHash: "abc",
    resolution: "1K",
    referenceImageCount: 4,
    quote,
  });
  const reserved = await book.markSubmitting((await book.list())[0]!.id);
  await book.markSubmitted(reserved.id);
  await assert.rejects(
    () => book.reserve({
      projectId: "FIRST_LIGHT_DEMO",
      workflowName: "expression_repair",
      workflowStep: "expression_repair",
      characterId: "MIRA",
      modelId: "gemini-nano-banana-3",
      targetKind: "expression",
      targetId: "noticing",
      attemptNo: 22,
      promptHash: "def",
      resolution: "1K",
      referenceImageCount: 4,
      quote,
    }),
    BudgetRejected,
  );
});

test("a lost repair response is not authorized again", () => {
  const decision = authorizeExplicitRequest({ responseLost: true });
  assert.equal(decision.allowed, false);
});
