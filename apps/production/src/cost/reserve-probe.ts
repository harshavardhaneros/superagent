import { openCallBook, OpenReservationError, BudgetRejected } from "./ledger.ts";
import { loadPricingCatalog, quoteImageCall } from "./pricing.ts";

const root = process.argv[2];
const attemptNo = Number(process.argv[3] ?? "1");
if (!root || !Number.isInteger(attemptNo) || attemptNo < 1) throw new Error("Usage: reserve-probe.ts <output-root> <attempt>");

const catalog = loadPricingCatalog();
const quote = quoteImageCall({ catalog, modelId: "gemini-nano-banana-3", imageSize: "1K", referenceImageCount: 0 });
const book = openCallBook(root, "PROBE", { totalUsd: "1.00000000", maxCalls: 5, maxPerCallUsd: null });

try {
  await book.reserve({
    projectId: "PROBE",
    workflowName: "character-design",
    workflowStep: "character_design",
    modelId: "gemini-nano-banana-3",
    targetKind: "character",
    targetId: "MIRA",
    attemptNo,
    promptHash: `attempt-${attemptNo}`,
    resolution: "1K",
    referenceImageCount: 0,
    quote,
  });
  console.log("reserved");
} catch (error) {
  if (error instanceof OpenReservationError || error instanceof BudgetRejected) {
    console.log("rejected");
    process.exitCode = 2;
  } else {
    throw error;
  }
}
