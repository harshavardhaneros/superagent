/**
 * Kavya scar repair smoke: one paid revision + technical QC + Opus post-repair QC.
 * Usage: NANO_BANANA_ALLOW_PAID=true npx tsx scripts/repair/tll-kavya-scar-repair-smoke-full.ts --live --confirm-paid
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { computeOpusTokenCost } from "../../src/qc/claude-code/opus-pricing.ts";
import { QcBudgetReservationLedger, qcReviewReserveUsd } from "../../src/qc/claude-code/qc-budget-reservation.ts";
import { runOpusImageQc, assertClaudeCodeReady } from "../../src/qc/claude-code/run-opus-image-qc.ts";
import { measureImage } from "../../src/qc/review.ts";
import { technicalChecks } from "../../src/qc/technical-v2.ts";
import { STILL_IMAGE_REPAIR_POLICY } from "../../src/qc/repair-policy.ts";
import { resolveTaskQcMetadata } from "../../src/qc/task-qc-registry.ts";
import { CHARACTER_DESIGN_QC_CHECKLIST_VERSION } from "../../src/qc/character-design-checklist.ts";
import { TLL_CANONICAL_APPROVED_DESIGN } from "../../src/qc/tll-canonical-design.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { runCharacterRevision } from "../../src/workflows/run.ts";
import { NanoBananaClient } from "../../src/providers/nano-banana.ts";
import { loadConfig, ledgerPolicy } from "../../src/config.ts";
import { openCallBook } from "../../src/cost/ledger.ts";
import { loadPricingCatalog } from "../../src/cost/pricing.ts";

const CAMPAIGN = "tll_repair_campaign_2026-12-18_audit";
const PARENT_ID = "ast_0c19519e-2b15-4ce3-856c-702e3e5f3847";
const EXPECTED_PARENT_SHA = "c57e6e3cf6e4680243ba0a60bba42b89f0e680b31337b2cb0d2e66d94739c091";

const REPAIR_PROMPT = `Add the required distinct scar to Kavya's own-left cheek (screen-right when she faces the camera), matching the approved character design reference.

Preserve the existing character's identity, facial structure, facial proportions, eye shape, eyebrows, nose, lips, skin tone, hairstyle, hairline, clothing, body proportions, pose, lighting, background and overall composition.

The scar should look like a natural, intentional distinguishing character mark. It must be clearly visible at the output's normal viewing resolution without appearing exaggerated or becoming an unrelated facial blemish.

Do not add freckles, extra scars, moles or other unrequested marks. Do not alter the opposite cheek. Do not beautify, redesign or reinterpret the character.

Make only the necessary localized correction.`;

const args = process.argv.slice(2);
if (!args.includes("--live") || !args.includes("--confirm-paid")) {
  console.error("Requires --live --confirm-paid");
  process.exit(1);
}

process.env.EROS_QC_CANONICAL_DESIGN_IDENTITY = "1";
process.env.EROS_ALLOW_CLAUDE_CODE_QC = "1";
process.env.EROS_CLAUDE_AUTH = process.env.EROS_CLAUDE_AUTH ?? "login";
delete process.env.EROS_QC_CHECKLIST_PROFILE;

const config = loadConfig();
if (!config.allowPaid) {
  console.error("NANO_BANANA_ALLOW_PAID must be true");
  process.exit(1);
}

const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const projectDir = store.projectDir(project.projectId);
const repairDir = join(projectDir, "repair-campaigns", CAMPAIGN, "repairs");
mkdirSync(repairDir, { recursive: true });

const outPath = join(repairDir, "kavya-scar-smoke-result.json");
const postOnly = args.includes("--post-only");
const forcedChild = args.find((_, i, a) => a[i - 1] === "--child") ?? null;
if (existsSync(outPath) && !postOnly) {
  const prior = JSON.parse(readFileSync(outPath, "utf8")) as { childAssetId?: string; generationAttempt?: string };
  if (prior.childAssetId && prior.generationAttempt === "completed" && prior.postRepairQc) {
    console.error(JSON.stringify({ error: "already_executed", outPath, childAssetId: prior.childAssetId }, null, 2));
    process.exit(0);
  }
}

const parent = store.getAsset(project.projectId, PARENT_ID);
const parentSha = createHash("sha256").update(store.readBytes(parent)).digest("hex");
if (parentSha !== EXPECTED_PARENT_SHA) {
  console.error(JSON.stringify({ error: "parent_hash_mismatch", expected: EXPECTED_PARENT_SHA, actual: parentSha }, null, 2));
  process.exit(1);
}

const meta = resolveTaskQcMetadata("character_design");
if (meta.checklistVersion !== CHARACTER_DESIGN_QC_CHECKLIST_VERSION) {
  console.error(JSON.stringify({ error: "checklist_meta_unexpected", meta }, null, 2));
  process.exit(1);
}

const preflight = {
  parentAssetId: PARENT_ID,
  parentSha256: parentSha,
  canonicalDesign: TLL_CANONICAL_APPROVED_DESIGN.CHAR_KAVYA,
  repairWorkflow: "runCharacterRevision",
  targetedPatchSupported: STILL_IMAGE_REPAIR_POLICY.targetedPatchSupported,
  targetedPatchReason: STILL_IMAGE_REPAIR_POLICY.targetedPatchReason,
  modelPolicy: STILL_IMAGE_REPAIR_POLICY.modelId,
  repairPrompt: REPAIR_PROMPT,
};

const ledger = openCallBook(config.outputRoot, project.projectId, ledgerPolicy(config, project.projectId));
const provider = new NanoBananaClient({
  modelId: config.model,
  apiKey: config.apiKey ?? "",
  apiBase: config.apiBase,
  apiVersion: config.apiVersion,
  timeoutMs: config.timeoutMs,
  allowPaid: config.allowPaid,
  confirmPaid: true,
  estimateUsd: config.estimateUsd,
  imageSize: config.imageSize,
});
const deps = { store, provider, imageSize: config.imageSize, maxPaidCalls: 1, ledger, catalog: loadPricingCatalog() };

let child = forcedChild ? store.getAsset(project.projectId, forcedChild) : undefined;
let genResult: Awaited<ReturnType<typeof runCharacterRevision>> | undefined;
if (!child && !postOnly) {
  console.error("[scar-smoke] starting one paid revision…");
  genResult = await runCharacterRevision(
    { project, characterCode: "CHAR_KAVYA", parentAssetId: PARENT_ID, note: REPAIR_PROMPT },
    deps,
  );
  child = genResult.assets[0];
  if (!child || genResult.status !== "completed") {
    writeFileSync(outPath, JSON.stringify({ ...preflight, executedAt: new Date().toISOString(), generationAttempt: "failed", genResult }, null, 2));
    console.error(JSON.stringify({ error: "generation_failed", genResult }, null, 2));
    process.exit(1);
  }
} else if (!child) {
  const existing = store.listAssets(project.projectId).find(
    (a) => a.parentAssetId === PARENT_ID && a.deliverableType === "character_design" && a.createdAt > "2026-12-18T10:00:00Z",
  );
  if (!existing) {
    console.error(JSON.stringify({ error: "no_child_for_post_only" }, null, 2));
    process.exit(1);
  }
  child = existing;
}

const childSha = createHash("sha256").update(store.readBytes(child)).digest("hex");
let generationCostUsd: number | null = null;
if (child.providerCallId) {
  try {
    const call = ledger.get(child.providerCallId);
    generationCostUsd = Number(call.actualCostUsd ?? call.estimatedCostUsd ?? 0) || null;
  } catch {
    generationCostUsd = null;
  }
}

const measured = measureImage(store.readBytes(child), child.mimeType);
const technical = technicalChecks({ measured, aspectRatio: "3:4", sceneMean: null });
const technicalFail = technical.filter((t) => t.result === "fail");

if (technicalFail.length) {
  const partial = {
    ...preflight,
    executedAt: new Date().toISOString(),
    generationAttempt: "completed",
    childAssetId: child.assetId,
    childSha256: childSha,
    parentAssetIdOnChild: child.parentAssetId,
    modelId: child.modelId,
    providerCallId: child.providerCallId,
    generationCostUsd,
    technical: { checks: technical, hardFails: technicalFail.map((t) => t.item) },
    postRepairQc: null,
    repairStatus: "technical_blocked",
  };
  writeFileSync(outPath, JSON.stringify(partial, null, 2));
  console.error(JSON.stringify({ error: "technical_blocked", partial }, null, 2));
  process.exit(1);
}

assertClaudeCodeReady();
const qcLedger = new QcBudgetReservationLedger(Number(process.env.EROS_CLAUDE_QC_BUDGET_USD ?? "500"));
process.env.EROS_CLAUDE_QC_BUDGET_AUTHORIZED = "1";

console.error("[scar-smoke] Opus post-repair QC…");
const opusResult = await runOpusImageQc({
  store,
  project,
  assetId: child.assetId,
  persistAssetQc: false,
  skipCache: true,
  budgetUsd: 500,
  budgetLedger: qcLedger,
  reviewReserveUsd: qcReviewReserveUsd(),
  spentUsd: () => qcLedger.snapshot().spentUsd,
  addSpend: () => {},
});

const submissionDir = join(projectDir, "qc-verdict-submissions");
const subs = existsSync(submissionDir)
  ? readdirSync(submissionDir)
      .filter((f) => f.endsWith(".json"))
      .map((f) => JSON.parse(readFileSync(join(submissionDir, f), "utf8")))
      .filter((s: { packetSnapshot?: { targetId?: string; asset?: { sha256?: string } } }) =>
        s.packetSnapshot?.targetId === child.assetId && s.packetSnapshot?.asset?.sha256 === childSha)
      .sort((a: { recordedAt: string }, b: { recordedAt: string }) => b.recordedAt.localeCompare(a.recordedAt))
  : [];
const submission = subs[0] as Record<string, unknown> | undefined;
const opusCost = computeOpusTokenCost(opusResult.usage);

const result = {
  campaignId: CAMPAIGN,
  executedAt: new Date().toISOString(),
  generationAttempt: "completed",
  ...preflight,
  childAssetId: child.assetId,
  childSha256: childSha,
  parentAssetIdOnChild: child.parentAssetId,
  modelId: child.modelId,
  providerCallId: child.providerCallId,
  generationCostUsd,
  technical: { checks: technical, allPass: true },
  postRepairQc: {
    checklistVersion: submission?.checklistVersion ?? meta.checklistVersion,
    submissionId: submission?.submissionId ?? null,
    verdict: submission?.verdict ?? null,
    workflowState: submission?.workflowState ?? null,
    answers: submission?.answers ?? null,
    opusOk: opusResult.ok,
    model: opusResult.resolvedModel,
    tokens: {
      input: opusResult.usage.inputTokens,
      output: opusResult.usage.outputTokens,
      cacheRead: opusResult.usage.cacheReadInputTokens,
      cacheCreation: opusResult.usage.cacheCreationInputTokens,
    },
    cost: opusCost,
  },
  comparison: {
    parentImagePath: parent.filePath,
    childImagePath: child.filePath,
    canonicalDesignId: TLL_CANONICAL_APPROVED_DESIGN.CHAR_KAVYA,
    note: "Full images preserved; cheek crops SCREEN-RIGHT = own-left when facing camera",
  },
  repairStatus:
    submission?.verdict === "pass"
      ? "repair_qc_passed"
      : submission?.verdict === "fail"
        ? "repair_qc_failed"
        : "repair_qc_pending",
  totalLifecycleCostUsd: (generationCostUsd ?? 0) + opusCost.totalActualUsd,
};

writeFileSync(outPath, JSON.stringify(result, null, 2));
writeFileSync(join(repairDir, "comparison-manifest.json"), JSON.stringify({
  parentId: PARENT_ID,
  childId: child.assetId,
  canonicalId: TLL_CANONICAL_APPROVED_DESIGN.CHAR_KAVYA,
  cropLabels: ["SCREEN-LEFT", "SCREEN-RIGHT"],
}, null, 2));

console.log(JSON.stringify(result, null, 2));