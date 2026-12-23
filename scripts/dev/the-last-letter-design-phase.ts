/**
 * Stage 1 generation: three design concepts per lead character.
 * Requires --confirm-paid on the CLI invocation pattern (env + argv).
 */
import { readFileSync } from "node:fs";
import { ledgerPolicy, loadConfig } from "../../src/config.ts";
import { openCallBook } from "../../src/cost/ledger.ts";
import { loadPricingCatalog } from "../../src/cost/pricing.ts";
import { assertWorldBibleValid } from "../../src/look/world-bible.ts";
import { createWorkflowVisionReviewer } from "../../src/qc/workflow-vision-reviewer.ts";
import { NanoBananaClient } from "../../src/providers/nano-banana.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { runCharacterDesign } from "../../src/workflows/run.ts";

const confirmPaid = process.argv.includes("--confirm-paid");
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
assertWorldBibleValid(project);

const config = loadConfig();
if (!confirmPaid) {
  console.error("Pass --confirm-paid to authorize Nano Banana 3 and Gemini vision QC.");
  process.exit(1);
}
if (!config.allowPaid || !config.apiKey) {
  console.error("NANO_BANANA_ALLOW_PAID and API key required.");
  process.exit(1);
}

const store = new FileAssetStore(config.outputRoot);
const ledger = openCallBook(config.outputRoot, project.projectId, ledgerPolicy(config, project.projectId));
await ledger.quarantineUnresolved();
const provider = new NanoBananaClient({
  modelId: config.model,
  apiKey: config.apiKey,
  apiBase: config.apiBase,
  apiVersion: config.apiVersion,
  timeoutMs: config.timeoutMs,
  allowPaid: config.allowPaid,
  confirmPaid: true,
  estimateUsd: config.estimateUsd,
  imageSize: config.imageSize,
});
const deps = {
  store,
  provider,
  imageSize: config.imageSize,
  catalog: loadPricingCatalog(),
  ledger,
  semanticReviewer: createWorkflowVisionReviewer(store, project.projectId, {
    apiKey: config.apiKey,
    apiBase: config.apiBase,
    authorized: true,
    visionModel: config.visionModel,
    ledger,
  }),
};

const results = [];
for (const characterCode of ["CHAR_KAVYA", "CHAR_ARJUN"]) {
  const outcome = await runCharacterDesign({ project, characterCode, candidateCount: 3, framing: "face" }, deps);
  results.push({
    characterCode,
    status: outcome.status,
    assets: outcome.assets.map((a) => ({ assetId: a.assetId, qc: a.qcStatus, designOptionId: a.designOptionId })),
    recommendation: outcome.comparison,
  });
}
console.log(JSON.stringify({ projectId: project.projectId, results, ledger: project.projectId }, null, 2));