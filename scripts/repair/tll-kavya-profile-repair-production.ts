/**
 * Kavya profile production repair — one generation + technical + Opus QC.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig, ledgerPolicy } from "../../src/config.ts";
import { openCallBook } from "../../src/cost/ledger.ts";
import { loadPricingCatalog } from "../../src/cost/pricing.ts";
import { NanoBananaClient } from "../../src/providers/nano-banana.ts";
import { buildReferenceSheetPrompt } from "../../src/prompts/recipes.ts";
import { computeOpusTokenCost } from "../../src/qc/claude-code/opus-pricing.ts";
import { QcBudgetReservationLedger, qcReviewReserveUsd } from "../../src/qc/claude-code/qc-budget-reservation.ts";
import { runOpusImageQc, assertClaudeCodeReady } from "../../src/qc/claude-code/run-opus-image-qc.ts";
import { REFERENCE_VIEW_QC_CHECKLIST_VERSION } from "../../src/qc/reference-view-semantic.ts";
import { measureImage } from "../../src/qc/review.ts";
import { technicalChecks } from "../../src/qc/technical-v2.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { generateOnce, persistResponse } from "../../src/workflows/run.ts";

const PRODUCTION_ID = "tll_production_2026-12-18";
const CAMPAIGN = "tll_repair_campaign_2026-12-18_audit";
const PARENT_ID = "ast_a1a06b05-368c-438f-908b-bff47b473f31";
const IDENTITY_ID = "ast_f4a114d0-44f3-4fc5-92c9-a0860b8ef588";
const VIEW = "profile";

const REPAIR_NOTE = `Adjust Kavya's head orientation to match the supplied approved profile-view reference. The correction must produce the intended side view, not merely redirect the eyes.

Preserve Kavya's identity, facial proportions, hairline, distinguishing marks including the own-left cheek scar, skin tone, clothing and overall character appearance.

Do not redesign the face, change her hairstyle, remove distinguishing marks, change the outfit, or introduce unrelated visual changes.

Use the supplied profile reference as the authoritative orientation guide.`;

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
  console.error("NANO_BANANA_ALLOW_PAID required");
  process.exit(1);
}

const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const projectDir = store.projectDir(project.projectId);
const outDir = join(projectDir, "production-executions", PRODUCTION_ID, "repairs");
mkdirSync(outDir, { recursive: true });
const outPath = join(outDir, "kavya-profile-repair-result.json");

if (existsSync(outPath)) {
  const prior = JSON.parse(readFileSync(outPath, "utf8")) as { childAssetId?: string; generationAttempt?: string };
  if (prior.childAssetId && prior.generationAttempt === "completed") {
    console.log(JSON.stringify({ already_done: prior.childAssetId }, null, 2));
    process.exit(0);
  }
}

const parent = store.getAsset(project.projectId, PARENT_ID);
const parentSha = createHash("sha256").update(store.readBytes(parent)).digest("hex");
const identity = store.getAsset(project.projectId, IDENTITY_ID);
const character = project.characters.find((c) => c.code === "CHAR_KAVYA")!;
const identityPurpose = `the accepted Kavya design with required scar. Match face, hair, skin, marks.`;
const references = [
  { index: 1, assetId: identity.assetId, role: "character_identity" as const, purpose: identityPurpose },
  { index: 2, assetId: parent.assetId, role: "character_identity" as const, purpose: "the current profile view to correct. Keep the person; fix head orientation only." },
];
const basePrompt = buildReferenceSheetPrompt(project, character, config.imageSize, references, [VIEW]);
const prompt = { ...basePrompt, text: `${basePrompt.text}\n\nTargeted correction: ${REPAIR_NOTE}` };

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

console.error("[profile-repair] one paid generation…");
const response = await generateOnce(deps, project.projectId, prompt, [
  { assetId: identity.assetId, role: "character_identity", purpose: identityPurpose, mimeType: identity.mimeType, bytes: store.readBytes(identity) },
  { assetId: parent.assetId, role: "character_identity", purpose: references[1]!.purpose, mimeType: parent.mimeType, bytes: store.readBytes(parent) },
], {
  workflowName: "reference-sheet",
  workflowStep: "image_repair",
  targetKind: "character",
  targetId: character.code,
  attemptNo: parent.revision + 1,
  characterId: character.code,
});

const saved = await persistResponse(deps, response, {
  project,
  projectId: project.projectId,
  deliverableType: "character_reference_sheet",
  entityCode: character.code,
  prompt,
  modelId: response.modelId,
  inputs: { recipe: prompt.recipeId, identity: identity.assetId, parent: parent.assetId, view: VIEW, repair: REPAIR_NOTE },
  revision: parent.revision + 1,
  parentAssetId: parent.assetId,
  providerCallId: response.providerCallId,
  designOptionId: identity.designOptionId,
  view: VIEW,
  referenceBytes: [
    { assetId: identity.assetId, bytes: store.readBytes(identity), purpose: identityPurpose },
    { assetId: parent.assetId, bytes: store.readBytes(parent), purpose: references[1]!.purpose },
  ],
});

const child = saved.assets[0]!;
const childSha = createHash("sha256").update(store.readBytes(child)).digest("hex");
let generationCostUsd: number | null = null;
if (child.providerCallId) {
  try {
    const call = ledger.get(child.providerCallId);
    generationCostUsd = Number(call.finalCostUsd ?? call.estimatedCostUsd ?? 0) || null;
  } catch { /* optional */ }
}

const technical = technicalChecks({ measured: measureImage(store.readBytes(child), child.mimeType), aspectRatio: "3:4", sceneMean: null });
const technicalFail = technical.filter((t) => t.result === "fail");
if (technicalFail.length) {
  writeFileSync(outPath, JSON.stringify({ generationAttempt: "completed", childAssetId: child.assetId, technicalFail, repairStatus: "technical_blocked" }, null, 2));
  process.exit(1);
}

assertClaudeCodeReady();
process.env.EROS_CLAUDE_QC_BUDGET_AUTHORIZED = "1";
const qcLedger = new QcBudgetReservationLedger(500);
const opus = await runOpusImageQc({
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

const subs = existsSync(join(projectDir, "qc-verdict-submissions"))
  ? readdirSync(join(projectDir, "qc-verdict-submissions"))
      .filter((f) => f.endsWith(".json"))
      .map((f) => JSON.parse(readFileSync(join(projectDir, "qc-verdict-submissions", f), "utf8")))
      .filter((s: { packetSnapshot?: { targetId?: string } }) => s.packetSnapshot?.targetId === child.assetId)
      .sort((a: { recordedAt: string }, b: { recordedAt: string }) => b.recordedAt.localeCompare(a.recordedAt))
  : [];
const submission = subs[0] as Record<string, unknown> | undefined;
const opusCost = computeOpusTokenCost(opus.usage);

const result = {
  productionExecutionId: PRODUCTION_ID,
  executedAt: new Date().toISOString(),
  generationAttempt: "completed",
  parentAssetId: PARENT_ID,
  parentSha256: parentSha,
  identityReferenceId: IDENTITY_ID,
  childAssetId: child.assetId,
  childSha256: childSha,
  providerCallId: child.providerCallId,
  modelId: child.modelId,
  repairPrompt: REPAIR_NOTE,
  generationCostUsd,
  technical: { checks: technical, allPass: true },
  postRepairQc: {
    checklistVersion: submission?.checklistVersion ?? REFERENCE_VIEW_QC_CHECKLIST_VERSION,
    submissionId: submission?.submissionId,
    verdict: submission?.verdict,
    answers: submission?.answers,
    cost: opusCost,
  },
  repairStatus: submission?.verdict === "pass" ? "repair_qc_passed" : submission?.verdict === "fail" ? "repair_qc_failed" : "repair_qc_pending",
  totalLifecycleCostUsd: (generationCostUsd ?? 0) + opusCost.totalActualUsd,
};

writeFileSync(outPath, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));