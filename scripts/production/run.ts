/**
 * Run look-dev stages for any project: every image generated one per call (Nano Banana), Claude Opus QC on
 * every image, up to 3 attempts. Characters get design / views / expressions / costumes; props, locations,
 * scene keys and storyboard frames are single images.
 *
 *   EROS_OUTPUT_ROOT=<root> node --experimental-strip-types scripts/production/run.ts --confirm-paid \
 *     --fixture fixtures/<PROJECT>/project.json --stage all|designs|refs|expressions|costumes|props|locations|scenes|storyboard|keyframes \
 *     [--only CODE,CODE] [--expr id1,id2]
 */
process.env.EROS_FULL_LOOKDEV = "1"; // uncapped dev ledger; downstream stages continue past a failed sibling
process.env.NANO_BANANA_ALLOW_PAID = "true";
process.env.EROS_ALLOW_CLAUDE_CODE_QC = "1";
process.env.EROS_CLAUDE_AUTH = process.env.EROS_CLAUDE_AUTH ?? "login";
process.env.EROS_SEMANTIC_REVIEWER = "claude_code_opus";
process.env.EROS_QC_CANONICAL_DESIGN_IDENTITY = "1"; // reference-view QC compares with the frozen design
// Expressions and costumes are made from the front view, so only the front view gates them.
process.env.EROS_REFERENCE_ANCHOR_VIEWS = process.env.EROS_REFERENCE_ANCHOR_VIEWS ?? "front";
process.env.EROS_SINGLE_IMAGE_REPAIR = "1"; // costumes, props, locations, scene keys get targeted repair
process.env.EROS_REPAIR_MAX_ATTEMPTS = process.env.EROS_REPAIR_MAX_ATTEMPTS ?? "3";

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { ledgerPolicy, loadConfig } from "../../src/config.ts";
import { openCallBook } from "../../src/cost/ledger.ts";
import { loadPricingCatalog } from "../../src/cost/pricing.ts";
import { validateWorldBible } from "../../src/look/world-bible.ts";
import { createOpusWorkflowVisionReviewer } from "../../src/qc/claude-code/workflow-opus-reviewer.ts";
import { requestedOpusModel, semanticReviewerConfigurationId } from "../../src/qc/claude-code/opus-model.ts";
import { acquireLiveQcLock } from "../../src/qc/live-qc-lock.ts";
import { imagedCharacters, imagedCostumes } from "../../src/look/cast.ts";
import { DESIGN_FREEZE_FILE } from "../../src/qc/prj-1147-approved-designs.ts";
import { STILL_IMAGE_REPAIR_POLICY } from "../../src/qc/repair-policy.ts";
import { reviewerHostStatus } from "../../src/qc/reviewer-host.ts";
import { NanoBananaClient } from "../../src/providers/nano-banana.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { referenceViewsForProject, selectedDesign } from "../../src/workflows/gates.ts";
import { runKeyframeFrames, runLocationDesigns, runPropReferences, runSceneKeys, runStoryboardFrames } from "../../src/workflows/deliverables.ts";
import { validateShotList } from "../../src/look/shot-list.ts";
import { runCharacterFromUploads } from "../../src/workflows/uploads.ts";
import { designCandidateCount, isHeroCharacter, passingDesignOptions, selectCharacterDesign } from "../../src/look/design-selection.ts";
import { runCharacterDesign, runCostumeReference, runExpressions, runReferenceSheet, type WorkflowDeps } from "../../src/workflows/run.ts";

const STAGES = ["designs", "refs", "expressions", "costumes", "props", "locations", "scenes", "storyboard", "keyframes"] as const;
type Stage = (typeof STAGES)[number];
const args = process.argv.slice(2);
const arg = (name: string) => args.find((_, i, a) => a[i - 1] === name);
const stageArg = arg("--stage") ?? "all";
const only = arg("--only");
const retryFailed = args.includes("--retry-failed");
// --expr a,b narrows the expressions stage to those ids (targeted re-runs after an audit).
const exprIds = (arg("--expr") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const passedViews = (code: string) => new Set(
  store.listAssets(project.projectId)
    .filter((a) => a.deliverableType === "character_reference_sheet" && a.entityCode === code && a.qcStatus === "pass" && a.workflowState !== "needs_person")
    .map((a) => a.view),
);
// "all" is look development up to scene keys; storyboard (step 7) runs only when asked for.
const run = (stage: Stage) => (stageArg === "all" && stage !== "storyboard" && stage !== "keyframes") || stageArg.split(",").includes(stage);
const CONCURRENCY = Number(process.env.EROS_FRESH_PARALLEL ?? 3);

if (!args.includes("--confirm-paid")) {
  console.error("Pass --confirm-paid (paid Nano Banana generation and Claude Opus QC).");
  process.exit(1);
}
const config = loadConfig();
if (/[\\/]outputs\/?$/.test(config.outputRoot)) {
  console.error(`Refusing to write into the legacy output root ${config.outputRoot}. Set EROS_OUTPUT_ROOT to a fresh folder.`);
  process.exit(1);
}
if (!config.apiKey) {
  console.error("Missing NANO_BANANA_API_KEY.");
  process.exit(1);
}
const host = reviewerHostStatus();
if (host.state !== "claude_code_opus_ready") {
  console.error(`Claude Opus QC is not ready: ${JSON.stringify(host)}`);
  process.exit(1);
}

// Any project: the fixture is required (built by build-fixture.ts from that project's hand-off).
const fixturePath = arg("--fixture");
if (!fixturePath) {
  console.error("usage: run.ts --confirm-paid --fixture fixtures/<PROJECT>/project.json --stage <stage> [--only CODES]");
  process.exit(2);
}
// prompt-notes.json beside the fixture is read fresh on every run: an agent adds a note and re-runs that
// picture without rebuilding the fixture or touching code.
const notesPath = join(dirname(fixturePath), "prompt-notes.json");
const freshNotes = existsSync(notesPath) ? (JSON.parse(readFileSync(notesPath, "utf8")) as { notes?: unknown[] }).notes ?? [] : undefined;
const project = projectFixtureSchema.parse({
  ...JSON.parse(readFileSync(fixturePath, "utf8")),
  ...(freshNotes ? { promptNotes: freshNotes } : {}),
});
const issues = validateWorldBible(project);
if (issues.length) {
  console.error(JSON.stringify(issues, null, 2));
  process.exit(1);
}

const store = new FileAssetStore(config.outputRoot);
const projectDir = store.projectDir(project.projectId);
mkdirSync(projectDir, { recursive: true });
writeFileSync(join(projectDir, "project.snapshot.json"), JSON.stringify(project, null, 2));
const runId = `fresh_grid_${new Date().toISOString().replace(/[:.]/g, "-")}`;
const releaseLock = acquireLiveQcLock(projectDir, runId);
const logPath = join(projectDir, "fresh-grid-run.jsonl");
const log = (line: Record<string, unknown>) => {
  const entry = { at: new Date().toISOString(), runId, ...line };
  writeFileSync(logPath, `${JSON.stringify(entry)}\n`, { flag: "a" });
  console.error(`[fresh] ${JSON.stringify(entry)}`);
};

const ledger = openCallBook(config.outputRoot, project.projectId, ledgerPolicy(config, project.projectId));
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
const deps: WorkflowDeps = {
  store,
  provider,
  imageSize: config.imageSize,
  catalog: loadPricingCatalog(),
  ledger,
  semanticReviewer: createOpusWorkflowVisionReviewer(store, project, { budgetUsd: Number(process.env.EROS_FRESH_QC_TRACK_USD ?? 2000) }),
  semanticReviewerMode: "claude_code_opus",
  semanticReviewerModel: requestedOpusModel(),
  semanticReviewerConfigurationId: semanticReviewerConfigurationId(requestedOpusModel()),
};

async function mapPool<T>(items: T[], fn: (item: T) => Promise<void>): Promise<void> {
  let index = 0;
  const worker = async () => {
    while (index < items.length) {
      const item = items[index++]!;
      try {
        await fn(item);
      } catch (error) {
        log({ event: "error", item: String((item as { code?: string }).code ?? item), message: error instanceof Error ? error.message : String(error) });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker));
}

const onlyCodes = (only ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const keep = <T extends { code: string }>(items: T[]) => (onlyCodes.length ? items.filter((item) => onlyCodes.includes(item.code) || onlyCodes.includes((item as { characterCode?: string }).characterCode ?? "")) : items);
// Unseen voices and crowds get no identity images (src/look/cast.ts).
const characters = keep(imagedCharacters(project));
const maxAttempts = STILL_IMAGE_REPAIR_POLICY.maxAttempts;
log({ event: "start", stage: stageArg, only, outputRoot: config.outputRoot, characters: characters.map((c) => c.code), maxAttempts });

function writeFreeze() {
  const designs: Record<string, string> = {};
  for (const character of project.characters) {
    const design = selectedDesign(store, project.projectId, character.code, project);
    if (design) designs[character.code] = design.assetId;
  }
  writeFileSync(join(projectDir, DESIGN_FREEZE_FILE), JSON.stringify({ writtenAt: new Date().toISOString(), runId, designs }, null, 2));
  log({ event: "design_freeze", designs });
}

if (run("designs")) {
  await mapPool(characters, async (character) => {
    const t0 = Date.now();
    // The "your photos" way in: a character with consented uploads gets its design from them, not designed.
    if (character.uploads?.length) {
      const fromUpload = await runCharacterFromUploads({ project, characterCode: character.code }, deps);
      log({ event: "design_from_upload", code: character.code, status: fromUpload.status, message: fromUpload.message, ms: Date.now() - t0, assets: fromUpload.assets.map((a) => `${a.assetId}:${a.deliverableType}:${a.qcStatus}`) });
      if (fromUpload.status === "completed") await selectCharacterDesign({ store, project, characterCode: character.code }).catch(() => undefined);
      return;
    }
    // WP2: best-of-3 for hero cards, 1 for the rest.
    const candidateCount = designCandidateCount(project, character);
    const outcome = await runCharacterDesign({ project, characterCode: character.code, candidateCount, framing: "face", maxAttempts, authorizeRepair: true }, deps);
    log({ event: "design", code: character.code, hero: isHeroCharacter(project, character), candidateCount, status: outcome.status, ms: Date.now() - t0, assets: outcome.assets.map((a) => `${a.assetId}:${a.qcStatus}`) });
    // Claude chooses among the QC-passed options with reasons from the card; a person confirms at G1.
    if (candidateCount > 1 || passingDesignOptions(store, project, character.code).length > 1) {
      try {
        const pick = await selectCharacterDesign({ store, project, characterCode: character.code });
        log({ event: "design_selection", code: character.code, chosen: pick.chosenAssetId, option: pick.chosenOptionId, by: pick.selectedBy, reasons: pick.reasons });
      } catch (error) {
        log({ event: "design_selection_failed", code: character.code, reason: (error as Error).message });
      }
    }
  });
  writeFreeze();
}

if (run("refs")) {
  await mapPool(characters, async (character) => {
    const design = selectedDesign(store, project.projectId, character.code, project);
    if (!design) return log({ event: "refs_blocked", code: character.code, reason: "no QC-passed design" });
    const views = [...referenceViewsForProject(project)].filter((v) => !retryFailed || !passedViews(character.code).has(v));
    if (!views.length) return log({ event: "refs_skip", code: character.code, reason: "all views already pass" });
    const t0 = Date.now();
    const outcome = await runReferenceSheet({ project, characterCode: character.code, identityAssetId: design.assetId, views, maxAttempts, authorizeRepair: true }, deps);
    log({ event: "refs", code: character.code, status: outcome.status, ms: Date.now() - t0, assets: outcome.assets.map((a) => `${a.view}:${a.qcStatus}`) });
  });
}

if (run("expressions")) {
  await mapPool(characters, async (character) => {
    const t0 = Date.now();
    const outcome = await runExpressions({ project, characterCode: character.code, maxAttempts, authorizeRepair: true, ...(exprIds.length ? { expressionIds: exprIds } : {}) }, deps);
    log({ event: "expressions", code: character.code, status: outcome.status, message: outcome.message.slice(0, 300), ms: Date.now() - t0 });
  });
}

if (run("costumes")) {
  await mapPool(keep(imagedCostumes(project)), async (costume) => {
    const t0 = Date.now();
    const outcome = await runCostumeReference({ project, characterCode: costume.characterCode, costumeCode: costume.code }, deps);
    log({ event: "costume", code: costume.code, status: outcome.status, message: outcome.message.slice(0, 200), ms: Date.now() - t0, assets: outcome.assets.map((a) => `${a.assetId}:${a.qcStatus}`) });
  });
}

if (run("props")) {
  await mapPool(keep(project.props), async (prop) => {
    const t0 = Date.now();
    const outcome = await runPropReferences({ project, propCode: prop.code }, deps);
    log({ event: "prop", code: prop.code, status: outcome.status, message: outcome.message.slice(0, 200), ms: Date.now() - t0 });
  });
}

if (run("locations")) {
  await mapPool(keep(project.locations), async (location) => {
    const t0 = Date.now();
    const outcome = await runLocationDesigns({ project, locationCode: location.code }, deps);
    log({ event: "location", code: location.code, status: outcome.status, message: outcome.message.slice(0, 200), ms: Date.now() - t0 });
  });
}

if (run("scenes")) {
  await mapPool(keep(project.scenes), async (scene) => {
    const t0 = Date.now();
    const outcome = await runSceneKeys({ project, sceneCode: scene.code }, deps);
    log({ event: "scene_key", code: scene.code, status: outcome.status, message: outcome.message.slice(0, 200), ms: Date.now() - t0 });
  });
}

if (run("storyboard")) {
  const report = validateShotList(project);
  log({ event: "shot_list_qc", ok: report.ok, shots: report.shots, storyboardFrames: report.storyboardFrames, errors: report.errors, warnings: report.warnings });
  if (!report.ok) {
    log({ event: "storyboard_blocked", reason: "shot list failed its QC" });
  } else {
    const marked = keep(project.shots.filter((shot) => shot.needsImage));
    // Pass 1: every frame that is not a match cut. Pass 2: match cuts, so the frame they match exists.
    for (const pass of [marked.filter((shot) => shot.storyboardReason !== "match_cut"), marked.filter((shot) => shot.storyboardReason === "match_cut")]) {
      await mapPool(pass, async (shot) => {
        const t0 = Date.now();
        const outcome = await runStoryboardFrames({ project, shotCode: shot.code }, deps);
        log({ event: "storyboard", code: shot.code, status: outcome.status, message: outcome.message.slice(0, 300), ms: Date.now() - t0, assets: outcome.assets.map((a) => `${a.assetId}:${a.qcStatus}`) });
      });
    }
  }
}

// Keyframes (step 7, after G1): only for shots Charith's strategy lists in project.keyframes.
if (run("keyframes")) {
  const shots = [...new Set(project.keyframes.map((frame) => frame.shotCode))].filter((code) => !onlyCodes.length || onlyCodes.includes(code));
  if (!shots.length) log({ event: "keyframes_blocked", reason: "No keyframe request in project.keyframes (Charith's generation strategy)." });
  await mapPool(shots, async (shotCode) => {
    const t0 = Date.now();
    const outcome = await runKeyframeFrames({ project, shotCode }, deps);
    log({ event: "keyframes", code: shotCode, status: outcome.status, message: outcome.message.slice(0, 300), ms: Date.now() - t0, assets: outcome.assets.map((a) => `${a.assetId}:${a.view}:${a.qcStatus}`) });
  });
}

log({ event: "done" });
releaseLock();
