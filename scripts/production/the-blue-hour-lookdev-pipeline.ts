/**
 * THE BLUE HOUR — full look-dev pipeline (paid Nano Banana + workflow vision QC).
 * Requires --confirm-paid. Resumable via inputsHash / findGenerated / findReusable.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ledgerPolicy, loadConfig } from "../../src/config.ts";
import { openCallBook } from "../../src/cost/ledger.ts";
import { loadPricingCatalog } from "../../src/cost/pricing.ts";
import { assertWorldBibleValid } from "../../src/look/world-bible.ts";
import { createWorkflowVisionReviewer } from "../../src/qc/workflow-vision-reviewer.ts";
import { STILL_IMAGE_REPAIR_POLICY } from "../../src/qc/repair-policy.ts";
import { NanoBananaClient } from "../../src/providers/nano-banana.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { referenceViewsForProject, selectedDesign } from "../../src/workflows/gates.ts";
import { summarizeLookDevPackage } from "../../src/workflows/lookdev-package.ts";
import { runCharacterDesign, runCostumeReference, runExpressions, runReferenceSheet, type WorkflowDeps } from "../../src/workflows/run.ts";
import { runLocationDesigns, runPropReferences, runSceneKeys } from "../../src/workflows/deliverables.ts";

const confirmPaid = process.argv.includes("--confirm-paid");
const skipDesign = process.argv.includes("--skip-design");
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/THE_BLUE_HOUR/project.json", "utf8")));
assertWorldBibleValid(project);

const config = loadConfig();
if (!confirmPaid) {
  console.error("Pass --confirm-paid to authorize Nano Banana generation and Gemini/Claude vision QC.");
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
const deps: WorkflowDeps = {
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

const stageLog: Array<{ stage: string; status: string; message: string; newAssets: number }> = [];
const characterCodes = project.characters.map((c) => c.code);

if (!skipDesign) {
  for (const characterCode of characterCodes) {
    const existing = selectedDesign(store, project.projectId, characterCode, project);
    if (existing) {
      stageLog.push({ stage: `design:${characterCode}`, status: "skipped", message: `Using QC-pass design ${existing.assetId}`, newAssets: 0 });
      continue;
    }
    const outcome = await runCharacterDesign(
      { project, characterCode, candidateCount: 3, framing: "face", maxAttempts: STILL_IMAGE_REPAIR_POLICY.maxAttempts, authorizeRepair: true },
      deps,
    );
    const pick = outcome.selected ?? outcome.assets.filter((a) => a.qcStatus === "pass").at(-1);
    stageLog.push({
      stage: `design:${characterCode}`,
      status: outcome.status,
      message: `${outcome.message} selected=${pick?.assetId ?? "none"}`,
      newAssets: outcome.assets.filter((a) => !a.reused).length,
    });
  }
}

for (const characterCode of characterCodes) {
  const design = selectedDesign(store, project.projectId, characterCode, project);
  if (!design) {
    stageLog.push({ stage: `refs:${characterCode}`, status: "blocked", message: "No QC-pass design", newAssets: 0 });
    continue;
  }
  const views = referenceViewsForProject(project);
  const refs = await runReferenceSheet(
    {
      project,
      characterCode,
      identityAssetId: design.assetId,
      views: [...views],
      maxAttempts: STILL_IMAGE_REPAIR_POLICY.maxAttempts,
      authorizeRepair: true,
    },
    deps,
  );
  stageLog.push({
    stage: `refs:${characterCode}`,
    status: refs.status,
    message: refs.message,
    newAssets: refs.assets.filter((a) => !a.reused).length,
  });
}

for (const characterCode of characterCodes) {
  const expr = await runExpressions({ project, characterCode, authorizeRepair: true, maxAttempts: STILL_IMAGE_REPAIR_POLICY.maxAttempts }, deps);
  stageLog.push({
    stage: `expressions:${characterCode}`,
    status: expr.status,
    message: expr.message,
    newAssets: expr.assets.filter((a) => !a.reused).length,
  });
}

for (const costume of project.costumes) {
  const cos = await runCostumeReference({ project, characterCode: costume.characterCode, costumeCode: costume.code }, deps);
  stageLog.push({
    stage: `costume:${costume.code}`,
    status: cos.status,
    message: cos.message,
    newAssets: cos.assets.filter((a) => !a.reused).length,
  });
}

const props = await runPropReferences({ project }, deps);
stageLog.push({ stage: "props", status: props.status, message: props.message, newAssets: props.assets.filter((a) => !a.reused).length });

const locations = await runLocationDesigns({ project }, deps);
stageLog.push({ stage: "locations", status: locations.status, message: locations.message, newAssets: locations.assets.filter((a) => !a.reused).length });

const scenes = await runSceneKeys({ project }, deps);
stageLog.push({ stage: "scene_keys", status: scenes.status, message: scenes.message, newAssets: scenes.assets.filter((a) => !a.reused).length });

const summary = summarizeLookDevPackage(store, project);
const outPath = join(store.projectDir(project.projectId), "blue-hour-pipeline-run.json");
const payload = {
  ranAt: new Date().toISOString(),
  confirmPaid: true,
  mocked: false,
  stageLog,
  lookDevSummary: summary,
  repairPolicy: STILL_IMAGE_REPAIR_POLICY,
};
await import("node:fs").then((fs) => fs.writeFileSync(outPath, JSON.stringify(payload, null, 2)));
console.log(JSON.stringify({ outPath, stageLog, lookDevBlockers: summary.blockers }, null, 2));