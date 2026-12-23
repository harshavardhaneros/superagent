import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { openCallBook } from "../../src/cost/ledger.ts";
import { loadPricingCatalog } from "../../src/qc/repair-brief.ts";
import { quoteImageCall } from "../../src/cost/pricing.ts";
import { remainingPilotBudget } from "../../src/qc/gemini-reviewer.ts";

const book = openCallBook("outputs", "FIRST_LIGHT_DEMO", { totalUsd: "5", maxCalls: 11, maxPerCallUsd: null });
const raw = JSON.parse(readFileSync("outputs/FIRST_LIGHT_DEMO/provider_calls.json", "utf8")) as {
  budget: { totalUsd: string; maxCalls: number; maxPerCallUsd: string | null };
  calls: Array<{ id: string; state: string; workflowStep: string; targetId: string; attemptNo: number; promptHash: string; submittedAt: string | null; costStatus: string; estimatedCostUsd: string | null; finalCostUsd: string | null; reservedCostUsd: string }>;
};
const st = statSync("outputs/FIRST_LIGHT_DEMO/provider_calls.json");
const catalog = loadPricingCatalog();
const quote = quoteImageCall({ catalog, modelId: "gemini-nano-banana-3", imageSize: "1K", referenceImageCount: 4 });
const assets = [
  "ast_d7b28f9a-bf52-4640-aa68-653f84e66ba5",
  "ast_23396880-3563-41c2-b7e6-8b4808f88eee",
  "ast_a0c87005-b086-4b34-a4ed-a724eee98587",
];
const originals = assets.map((id) => {
  const meta = JSON.parse(readFileSync(`outputs/FIRST_LIGHT_DEMO/assets/${id}/metadata.json`, "utf8"));
  const bytes = readFileSync(`outputs/FIRST_LIGHT_DEMO/assets/${id}/image.png`);
  const qc = JSON.parse(readFileSync(`outputs/FIRST_LIGHT_DEMO/assets/${id}/qc.json`, "utf8"));
  return {
    id,
    view: meta.view,
    qcStatus: meta.qcStatus,
    approval: meta.approval.state,
    shaMatches: meta.sha256 === createHash("sha256").update(bytes).digest("hex"),
    bytes: bytes.length,
    providerCallId: meta.providerCallId,
    qcVerdict: qc.verdict,
    packetHint: qc.packetId ?? null,
  };
});
const repairSteps = raw.calls.filter((call) => call.workflowStep === "expression_repair" || call.workflowName === "expression_repair");
const pilot = JSON.parse(readFileSync("outputs/FIRST_LIGHT_DEMO/qc-vision-pilot.json", "utf8")) as { spentUsd?: number };
console.log(JSON.stringify({
  ledger: {
    mtime: st.mtime.toISOString(),
    bytes: st.size,
    storedBudget: raw.budget,
    bookPaidAttempts: book.paidAttempts(),
    bookRemainingUsd: book.remaining().toString(),
    callCount: raw.calls.length,
    states: raw.calls.reduce<Record<string, number>>((map, call) => { map[call.state] = (map[call.state] ?? 0) + 1; return map; }, {}),
    attempts: raw.calls.map((call) => ({ step: call.workflowStep, target: call.targetId, attempt: call.attemptNo, state: call.state, hash: call.promptHash.slice(0, 12) })),
  },
  quote,
  twoReserve: quote.reserveUsd,
  qcPilotSpentUsd: pilot.spentUsd ?? null,
  qcRemaining: remainingPilotBudget({ reservedUnpricedUsd: 0.04848, knownSpendUsd: (pilot.spentUsd ?? 0) - 0.04848 }),
  originals,
  priorRepairCalls: repairSteps.length,
}, null, 2));
