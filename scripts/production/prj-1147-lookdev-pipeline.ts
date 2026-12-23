/**
 * PRJ_1147_CALL — look-dev from frozen world hand-off (paid generation when configured).
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { ledgerPolicy, loadConfig } from "../../src/config.ts";
import { openCallBook } from "../../src/cost/ledger.ts";
import { loadPricingCatalog } from "../../src/cost/pricing.ts";
import { validateWorldBible } from "../../src/look/world-bible.ts";
import { loadWorldHandoffFromFile } from "../../src/look/world-handoff-io.ts";
import { handoffToProjectFixture } from "../../src/look/handoff-to-fixture.ts";
import { createWorkflowVisionReviewer } from "../../src/qc/workflow-vision-reviewer.ts";
import { STILL_IMAGE_REPAIR_POLICY } from "../../src/qc/repair-policy.ts";
import { NanoBananaClient } from "../../src/providers/nano-banana.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { referenceViewsForProject, selectedDesign } from "../../src/workflows/gates.ts";
import { summarizeLookDevPackage } from "../../src/workflows/lookdev-package.ts";
import { runLocationDesigns, runPropReferences, runSceneKeys } from "../../src/workflows/deliverables.ts";
import { runCharacterDesign, runCostumeReference, runReferenceSheet, type WorkflowDeps } from "../../src/workflows/run.ts";

const HANDOFF = "PRJ_1147_CALL-world-handoff-rev57.json";
const confirmPaid = process.argv.includes("--confirm-paid");
const validation = loadWorldHandoffFromFile(HANDOFF);
if (!validation.ok || !validation.handoff) {
  console.error(validation.errors);
  process.exit(1);
}
const project = projectFixtureSchema.parse(handoffToProjectFixture(validation.handoff, HANDOFF));
const wbIssues = validateWorldBible(project);
if (wbIssues.length) {
  console.error(wbIssues);
  process.exit(1);
}

if (!confirmPaid) {
  console.error("Dry config check only. Pass --confirm-paid to run Nano Banana + vision QC.");
  console.log(JSON.stringify({
    projectId: project.projectId,
    handoffRev: project.worldHandoffBinding?.bibleRev,
    characters: project.characters.length,
    costumes: project.costumes.length,
    props: project.props.length,
    locations: project.locations.length,
    sceneKeys: project.scenes.length,
    expressions: 0,
    referenceViewsPerCharacter: referenceViewsForProject(project).length,
  }, null, 2));
  process.exit(0);
}

const config = loadConfig();
if (!config.allowPaid || !config.apiKey) {
  console.error("NANO_BANANA_ALLOW_PAID and API key required.");
  process.exit(1);
}

const store = new FileAssetStore(config.outputRoot);
const ledger = openCallBook(config.outputRoot, project.projectId, ledgerPolicy(config, project.projectId));
await ledger.quarantineUnresolved();
const deps: WorkflowDeps = {
  store,
  provider: new NanoBananaClient({
    modelId: config.model,
    apiKey: config.apiKey,
    apiBase: config.apiBase,
    apiVersion: config.apiVersion,
    timeoutMs: config.timeoutMs,
    allowPaid: config.allowPaid,
    confirmPaid: true,
    estimateUsd: config.estimateUsd,
    imageSize: config.imageSize,
  }),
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

const stageLog: Array<{ stage: string; status: string; newAssets: number; message: string }> = [];
const characterCodes = project.characters.map((c) => c.code);

for (const characterCode of characterCodes) {
  if (selectedDesign(store, project.projectId, characterCode, project)) continue;
  const outcome = await runCharacterDesign(
    { project, characterCode, candidateCount: 3, framing: "face", maxAttempts: STILL_IMAGE_REPAIR_POLICY.maxAttempts, authorizeRepair: true },
    deps,
  );
  stageLog.push({ stage: `design:${characterCode}`, status: outcome.status, newAssets: outcome.assets.filter((a) => !a.reused).length, message: outcome.message });
}

const views = referenceViewsForProject(project);
for (const characterCode of characterCodes) {
  const design = selectedDesign(store, project.projectId, characterCode, project);
  if (!design) continue;
  const refs = await runReferenceSheet(
    { project, characterCode, identityAssetId: design.assetId, views: [...views], maxAttempts: STILL_IMAGE_REPAIR_POLICY.maxAttempts, authorizeRepair: true },
    deps,
  );
  stageLog.push({ stage: `refs:${characterCode}`, status: refs.status, newAssets: refs.assets.filter((a) => !a.reused).length, message: refs.message });
}

for (const costume of project.costumes) {
  const cos = await runCostumeReference({ project, characterCode: costume.characterCode, costumeCode: costume.code }, deps);
  stageLog.push({ stage: `costume:${costume.code}`, status: cos.status, newAssets: cos.assets.filter((a) => !a.reused).length, message: cos.message });
}

const props = await runPropReferences({ project }, deps);
stageLog.push({ stage: "props", status: props.status, newAssets: props.assets.filter((a) => !a.reused).length, message: props.message });

const locations = await runLocationDesigns({ project }, deps);
stageLog.push({ stage: "locations", status: locations.status, newAssets: locations.assets.filter((a) => !a.reused).length, message: locations.message });

const scenes = await runSceneKeys({ project }, deps);
stageLog.push({ stage: "scene_keys", status: scenes.status, newAssets: scenes.assets.filter((a) => !a.reused).length, message: scenes.message });

const summary = summarizeLookDevPackage(store, project);
const outPath = join(store.projectDir(project.projectId), "prj-1147-pipeline-run.json");
writeFileSync(outPath, JSON.stringify({
  ranAt: new Date().toISOString(),
  confirmPaid: true,
  handoffBinding: project.worldHandoffBinding,
  stageLog,
  lookDevSummary: summary,
  toConfirmAtG1Preserved: validation.handoff.to_confirm_at_g1.length,
}, null, 2));
console.log(JSON.stringify({ outPath, stageLog, blockers: summary.blockers }, null, 2));