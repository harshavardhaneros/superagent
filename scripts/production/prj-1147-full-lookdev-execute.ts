/**
 * Full PRJ_1147_CALL look-dev: 88 manifest deliverables, paid generation + semantic QC + repair.
 * Requires --confirm-paid. Sets uncapped ledger policy via EROS_PRJ_1147_FULL_LOOKDEV.
 */
process.env.EROS_PRJ_1147_FULL_LOOKDEV = "1";
process.env.EROS_ALLOW_PAID_VISION_QC = process.env.EROS_ALLOW_PAID_VISION_QC ?? "true";
process.env.EROS_VISION_PILOT_CAP_USD = process.env.EROS_VISION_PILOT_CAP_USD ?? "500";
process.env.NANO_BANANA_ALLOW_PAID = process.env.NANO_BANANA_ALLOW_PAID ?? "true";
process.env.EROS_ALLOW_CLAUDE_CODE_QC = process.env.EROS_ALLOW_CLAUDE_CODE_QC ?? "1";
process.env.EROS_CLAUDE_AUTH = process.env.EROS_CLAUDE_AUTH ?? "login";
process.env.EROS_SEMANTIC_REVIEWER = process.env.EROS_SEMANTIC_REVIEWER ?? "claude_code_opus";

import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ledgerPolicy, loadConfig } from "../../src/config.ts";
import { openCallBook } from "../../src/cost/ledger.ts";
import { loadPricingCatalog } from "../../src/cost/pricing.ts";
import { createOpusWorkflowVisionReviewer } from "../../src/qc/claude-code/workflow-opus-reviewer.ts";
import { validateWorldBible } from "../../src/look/world-bible.ts";
import { loadWorldHandoffFromFile } from "../../src/look/world-handoff-io.ts";
import { handoffToProjectFixture } from "../../src/look/handoff-to-fixture.ts";
import { createWorkflowVisionReviewer } from "../../src/qc/workflow-vision-reviewer.ts";
import { reviewerHostStatus } from "../../src/qc/reviewer-host.ts";
import { STILL_IMAGE_REPAIR_POLICY } from "../../src/qc/repair-policy.ts";
import { semanticReviewerConfigurationId, requestedOpusModel } from "../../src/qc/claude-code/opus-model.ts";
import { NanoBananaClient } from "../../src/providers/nano-banana.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { referenceViewsForProject, selectedDesign } from "../../src/workflows/gates.ts";
import { summarizeLookDevPackage } from "../../src/workflows/lookdev-package.ts";
import { runLocationDesigns, runPropReferences, runSceneKeys } from "../../src/workflows/deliverables.ts";
import { runCharacterDesign, runCostumeReference, runReferenceSheet, type WorkflowDeps } from "../../src/workflows/run.ts";

const HANDOFF = "PRJ_1147_CALL-world-handoff-rev57.json";
const CONCURRENCY = Number(process.env.EROS_PRJ_1147_PARALLEL ?? 2);
const confirmPaid = process.argv.includes("--confirm-paid");
/** all | refs | costumes | props — resume without redoing earlier stages */
const FROM_STAGE = process.env.EROS_PRJ_1147_FROM ?? "all";
const RUN = {
  designs: FROM_STAGE === "all",
  refs: FROM_STAGE === "all" || FROM_STAGE === "refs",
  costumes: FROM_STAGE === "all" || FROM_STAGE === "refs" || FROM_STAGE === "costumes",
  downstream: FROM_STAGE === "all" || FROM_STAGE === "props" || FROM_STAGE === "costumes",
};

async function mapPool<T, R>(items: T[], concurrency: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let index = 0;
  async function worker() {
    while (index < items.length) {
      const i = index++;
      results[i] = await fn(items[i]!);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
  return results;
}

function appendLog(path: string, line: Record<string, unknown>) {
  writeFileSync(path, `${JSON.stringify({ at: new Date().toISOString(), ...line })}\n`, { flag: "a" });
}

const validation = loadWorldHandoffFromFile(HANDOFF);
if (!validation.ok || !validation.handoff) {
  console.error(validation.errors);
  process.exit(1);
}
const project = projectFixtureSchema.parse(handoffToProjectFixture(validation.handoff, HANDOFF));
if (validateWorldBible(project).length) process.exit(1);

if (!confirmPaid) {
  console.error("Pass --confirm-paid.");
  process.exit(1);
}

const config = loadConfig();
if (!config.apiKey) {
  console.error("Missing NANO_BANANA_API_KEY or GEMINI_API_KEY in .env");
  process.exit(1);
}
if (!config.allowPaid) {
  console.error("NANO_BANANA_ALLOW_PAID must be true");
  process.exit(1);
}

const host = reviewerHostStatus();
const wantClaude = (process.env.EROS_SEMANTIC_REVIEWER ?? "claude_code_opus") === "claude_code_opus";
const qcMode = host.state === "claude_code_opus_ready" ? "claude_code_opus" : wantClaude ? "blocked" : "paid_gemini";
if (qcMode === "claude_code_opus") {
  console.error(`Semantic QC: Claude Opus via world_bible_qc MCP (${host.authenticationMethod})`);
} else if (qcMode === "blocked") {
  console.error(`Semantic QC blocked (Claude login required): ${host.reason}`);
  process.exit(1);
} else {
  console.error(`Semantic QC: Gemini vision (Claude blocked: ${host.reason}).`);
}

const store = new FileAssetStore(config.outputRoot);
const projectDir = store.projectDir(project.projectId);
mkdirSync(projectDir, { recursive: true });
if (!existsSync(join(projectDir, "deliverable-manifest.json"))) {
  copyFileSync(join("outputs", "PRJ_1147_CALL", "deliverable-manifest.json"), join(projectDir, "deliverable-manifest.json"));
}
const logPath = join(projectDir, "full-lookdev-execution.jsonl");
const ledger = openCallBook(config.outputRoot, project.projectId, ledgerPolicy(config, project.projectId));
const quarantined = await ledger.quarantineUnresolved();
for (const call of quarantined) {
  if (call.assetId && existsSync(join(projectDir, "assets", call.assetId, "image.png"))) {
    await ledger.reconcile(call.id, {
      state: "succeeded",
      note: "Stale reservation cleared after successful asset write.",
      finalUsd: call.reservedCostUsd ?? call.quotedEstimatedUsd,
      costStatus: "provider_reported",
    });
  } else {
    await ledger.reconcile(call.id, {
      state: "failed_unbilled",
      note: "Stale reservation cleared without a stored asset.",
      costStatus: "no_charge",
    });
  }
}

const provider = new NanoBananaClient({
  modelId: config.model,
  apiKey: config.apiKey,
  apiBase: config.apiBase,
  apiVersion: config.apiVersion,
  timeoutMs: config.timeoutMs,
  allowPaid: true,
  confirmPaid: true,
  estimateUsd: config.estimateUsd,
  imageSize: config.imageSize,
});

const semanticReviewer = qcMode === "claude_code_opus"
  ? createOpusWorkflowVisionReviewer(store, project, { budgetUsd: Number(process.env.EROS_PRJ_1147_QC_BUDGET_USD ?? 200) })
  : createWorkflowVisionReviewer(store, project.projectId, {
    apiKey: config.apiKey,
    apiBase: config.apiBase,
    authorized: config.allowPaidVisionQc,
    visionModel: config.visionModel,
    ledger,
  });

const deps: WorkflowDeps = {
  store,
  provider,
  imageSize: config.imageSize,
  catalog: loadPricingCatalog(),
  ledger,
  semanticReviewer,
  semanticReviewerMode: qcMode === "claude_code_opus" ? "claude_code_opus" : "paid_gemini",
  semanticReviewerModel: qcMode === "claude_code_opus" ? requestedOpusModel() : config.visionModel,
  semanticReviewerConfigurationId: qcMode === "claude_code_opus"
    ? semanticReviewerConfigurationId(requestedOpusModel())
    : `gemini_vision:${config.visionModel}`,
};

const characterCodes = project.characters.map((c) => c.code);
appendLog(logPath, { event: "start", qcMode, characters: characterCodes.length });

if (RUN.designs) await mapPool(characterCodes, CONCURRENCY, async (characterCode) => {
  if (selectedDesign(store, project.projectId, characterCode, project)) {
    appendLog(logPath, { event: "design_skip", characterCode });
    return;
  }
  const t0 = Date.now();
  const outcome = await runCharacterDesign(
    { project, characterCode, candidateCount: 1, framing: "face", maxAttempts: STILL_IMAGE_REPAIR_POLICY.maxAttempts, authorizeRepair: true },
    deps,
  );
  appendLog(logPath, { event: "design", characterCode, status: outcome.status, ms: Date.now() - t0, assets: outcome.assets.map((a) => a.assetId) });
});

const views = referenceViewsForProject(project);
if (RUN.refs) await mapPool(characterCodes, CONCURRENCY, async (characterCode) => {
  const design = selectedDesign(store, project.projectId, characterCode, project);
  if (!design) {
    appendLog(logPath, { event: "refs_blocked", characterCode, reason: "no design" });
    return;
  }
  const t0 = Date.now();
  const refs = await runReferenceSheet(
    { project, characterCode, identityAssetId: design.assetId, views: [...views], maxAttempts: STILL_IMAGE_REPAIR_POLICY.maxAttempts, authorizeRepair: true },
    deps,
  );
  appendLog(logPath, { event: "refs", characterCode, status: refs.status, ms: Date.now() - t0, new: refs.assets.filter((a) => !a.reused).length });
});

if (RUN.costumes) await mapPool(project.costumes, CONCURRENCY, async (costume) => {
  const t0 = Date.now();
  const cos = await runCostumeReference({ project, characterCode: costume.characterCode, costumeCode: costume.code }, deps);
  appendLog(logPath, { event: "costume", code: costume.code, status: cos.status, ms: Date.now() - t0 });
});

if (RUN.downstream) {
  const props = await runPropReferences({ project }, deps);
  appendLog(logPath, { event: "props", status: props.status, count: props.assets.length });

  const locations = await runLocationDesigns({ project }, deps);
  appendLog(logPath, { event: "locations", status: locations.status, count: locations.assets.length });

  const scenes = await runSceneKeys({ project }, deps);
  appendLog(logPath, { event: "scene_keys", status: scenes.status, count: scenes.assets.length });
} else {
  appendLog(logPath, { event: "downstream_skipped", fromStage: FROM_STAGE });
}

const summary = summarizeLookDevPackage(store, project);
const assets = store.listAssets(project.projectId).filter((a) => a.lineage === "current");
const out = {
  completedAt: new Date().toISOString(),
  qcMode,
  claudeBlockedReason: qcMode === "paid_gemini" ? host.reason : null,
  assetCount: assets.length,
  qcPass: assets.filter((a) => a.qcStatus === "pass").length,
  lookDevSummary: summary,
  handoffBinding: project.worldHandoffBinding,
};
writeFileSync(join(projectDir, "full-lookdev-summary.json"), JSON.stringify(out, null, 2));
appendLog(logPath, { event: "complete", ...out });
console.log(JSON.stringify(out, null, 2));