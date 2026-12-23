/**
 * Image-by-image QC audit for TLL full-25 Opus batch + production checklist snapshot.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { buildImageChecklist } from "../../src/qc/checklist-v2.ts";
import { computeOpusTokenCost } from "../../src/qc/claude-code/opus-pricing.ts";
import { buildCharacterDesignOpusReqcItems, buildCharacterDesignSemanticItems } from "../../src/qc/character-design-checklist.ts";
import { buildExpressionImageChecklist, EXPRESSION_QC_CHECKLIST_VERSION } from "../../src/qc/expression-checklist.ts";
import { buildCostumeSemanticItems } from "../../src/qc/costume-checklist.ts";
import { buildPropSemanticItems } from "../../src/qc/prop-checklist.ts";
import { buildLocationSemanticItems } from "../../src/qc/location-checklist.ts";
import { buildSceneKeySemanticItems } from "../../src/qc/scene-key-checklist.ts";
import { buildReferenceViewSemanticItems, REFERENCE_VIEW_QC_CHECKLIST_VERSION } from "../../src/qc/reference-view-semantic.ts";
import { qcApprovedReferences } from "../../src/qc/tll-canonical-design.ts";
import { technicalChecks } from "../../src/qc/technical-v2.ts";
import { measureImage } from "../../src/qc/review.ts";
import { resolveTaskQcMetadata } from "../../src/qc/task-qc-registry.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { INDEPENDENT_BY_ASSET, defaultPassExplanation, type RepairEligibilityGroup } from "./tll-25-independent-assessments.ts";

const LIVE = "tll_full_25_opus_reqc_v2_2026-12-18_live";
const DRY = "tll_full_25_opus_reqc_v2_2026-12-18";
const CAMPAIGN = "tll_repair_campaign_2026-12-18_audit";

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const projectDir = store.projectDir(project.projectId);
const campaignDir = join(projectDir, "repair-campaigns", CAMPAIGN);
mkdirSync(campaignDir, { recursive: true });

const manifest = JSON.parse(readFileSync(join(projectDir, "claude-opus-reqc", DRY, "batch-manifest.json"), "utf8")) as {
  evaluations: Array<Record<string, unknown>>;
  canonicalApprovedDesign?: Record<string, { assetId: string }>;
};
const liveDir = join(projectDir, "claude-opus-reqc", LIVE, "live");

function stageChecklistDoc(): Record<string, unknown> {
  const char = project.characters[0]!;
  const refs: never[] = [];
  return {
    runtimePath: "resolveTaskQcMetadata → buildImageChecklist → getQcPacketForAsset → qc-reviewer + qc-judgement → MCP → recordIndependentVerdict",
    technicalChecks: ["image_readable", "aspect_ratio", "not_blank", "no_unwanted_text", "no_watermark", "colour_match (optional)"],
    stages: {
      character_design: {
        version: "character_design_v2_simple",
        semanticIds: ["character_traits_and_marks", "character_design_consistency"],
        sampleExpected: buildCharacterDesignSemanticItems({ project, character: char, identityIds: [], checklistVersion: "character_design_v2_simple" }).map((i) => ({ id: i.item, description: i.description, expected: i.expected, mustPass: i.mustPass })),
        historicalLabelOnBatch: "character_design_opus_reqc_v1 (semantic equivalent)",
      },
      character_reference_view: {
        version: REFERENCE_VIEW_QC_CHECKLIST_VERSION,
        semanticIds: ["requested_view_match", "character_identity"],
        adjustReferenceViewChecks: "profile/front/three_quarter/back expected strings",
        sampleExpected: buildReferenceViewSemanticItems({ project, character: char, referenceView: "profile", identityIds: [] }).map((i) => ({ id: i.item, expected: i.expected })),
      },
      character_expression: {
        version: EXPRESSION_QC_CHECKLIST_VERSION,
        semanticIds: ["character_identity", "requested_expression_present"],
        sampleExpected: buildExpressionImageChecklist({ project, characterCode: char.code, expressionId: "neutral", references: refs }).map((i) => ({ id: i.item, expected: i.expected })),
      },
      character_costume: { version: "costume_v1", implemented: true, semanticSample: buildCostumeSemanticItems({ character: char, costume: project.costumes[0], identityIds: [], costumeIds: [] }).map((i) => i.item) },
      prop: { version: "prop_v1", implemented: true },
      location: { version: "location_v1", implemented: true },
      scene_key: { version: "scene_key_v1", implemented: true },
      storyboard_frames: { implemented: false, note: "generic stills items in checklist-v2 default branch; no dedicated storyboard deliverableType in task-qc-registry" },
      keyframes: { implemented: false, note: "keyframe cards inform expression fallback only; no keyframe_image QC task" },
      frame_patches: { implemented: false, note: "no checklist module registered" },
    },
    verdictHandling: "qc-judgement: pass/fail/not_visible/needs_person; low confidence on required items → needs_person",
    repairFeedback: "buildTargetedRepairPrompt from failed semantic items only after eligibility validation",
  };
}

const rows = [];
const groupCounts: Record<RepairEligibilityGroup, number> = {
  A_valid_pass: 0,
  B_confirmed_repairable: 0,
  C_uncertain: 0,
  D_technical_block: 0,
};

for (const ev of manifest.evaluations as Array<{
  assetId: string;
  characterCode: string;
  characterName: string;
  stage: string;
  deliverableType: string;
  checklistVersion: string;
  sourceSha256: string;
  technicalHardFailures?: string[];
}>) {
  const asset = store.getAsset(project.projectId, ev.assetId);
  const bytes = store.readBytes(asset);
  const sha = createHash("sha256").update(bytes).digest("hex");
  const measured = measureImage(bytes, asset.mimeType);
  const technical = technicalChecks({ measured, aspectRatio: "3:4", sceneMean: null });
  const refs = qcApprovedReferences(store, project.projectId, asset);
  const runtimeChecklist = buildImageChecklist({
    deliverableType: asset.deliverableType,
    project,
    entityCode: asset.entityCode,
    expressionId: asset.view,
    referenceView: asset.view,
    references: refs,
  });
  const runtimeSemantic = runtimeChecklist.filter((r) => r.kind !== "technical");
  const livePath = join(liveDir, `${ev.assetId}.json`);
  const live = JSON.parse(readFileSync(livePath, "utf8"));
  const identityRef = manifest.canonicalApprovedDesign?.[asset.entityCode]?.assetId ?? asset.referenceAssetIds[0] ?? null;

  const answers = (live.answers ?? []) as Array<{ item: string; answer: string; evidence: string; confidence?: number }>;
  const indep = INDEPENDENT_BY_ASSET[ev.assetId] ?? defaultPassExplanation(ev.stage, live.verdict);
  groupCounts[indep.repairEligibilityGroup]++;

  let requestedTask = ev.stage;
  if (asset.deliverableType === "expression_set") requestedTask = `${asset.view} expression portrait`;
  if (asset.deliverableType === "character_reference_sheet") requestedTask = `${asset.view} reference view`;

  const cost = live.cost ? { ...live.cost } : null;
  if (live.usage && cost) {
    const r = computeOpusTokenCost(live.usage);
    cost.reconciliationDeltaUsd = r.reconciliationDeltaUsd;
  }

  rows.push({
    assetId: ev.assetId,
    character: ev.characterName,
    entityCode: ev.characterCode,
    stage: ev.stage,
    requestedTask,
    deliverableType: ev.deliverableType,
    checklistPersisted: live.checklistVersion,
    checklistRuntimeVersion: resolveTaskQcMetadata(asset.deliverableType).checklistVersion,
    semanticItemDefinitions: runtimeSemantic.map((s) => ({ id: s.item, description: s.description, expected: s.expected, mustPass: s.mustPass })),
    identityReferenceAssetId: identityRef,
    imageHash: sha,
    hashMatchesManifest: sha === ev.sourceSha256,
    technicalChecks: technical.map((t) => ({ item: t.item, result: t.result, evidence: t.evidence })),
    semanticResults: answers.map((a) => ({
      item: a.item,
      result: a.answer,
      evidence: a.evidence,
      confidence: a.confidence ?? null,
    })),
    originalOpusVerdict: live.verdict,
    independentVerdict: indep.independentVerdict,
    repairEligibilityGroup: indep.repairEligibilityGroup,
    opusFailureJustified: indep.opusFailureJustified,
    explanation: indep.explanation,
    repairFeedback: indep.repairFeedback ?? null,
    opusCost: cost,
    tokens: live.tokens ?? null,
  });
}

const summary = {
  total: rows.length,
  originalOpus: { pass: rows.filter((r) => r.originalOpusVerdict === "pass").length, fail: rows.filter((r) => r.originalOpusVerdict === "fail").length },
  independent: {
    pass: rows.filter((r) => r.independentVerdict === "pass").length,
    fail: rows.filter((r) => r.independentVerdict === "fail").length,
    uncertain: rows.filter((r) => r.independentVerdict === "uncertain").length,
  },
  repairEligibilityGroups: groupCounts,
};

const payload = {
  auditedAt: new Date().toISOString(),
  liveBatchId: LIVE,
  dryBatchId: DRY,
  campaignId: CAMPAIGN,
  productionChecklistAudit: stageChecklistDoc(),
  summary,
  rows,
};

writeFileSync(join(campaignDir, "image-by-image-qc-audit.json"), JSON.stringify(payload, null, 2));

// Merge into qc-verdict-audit rows for dashboard (append-only enrichment file)
const enriched = rows.map((r) => ({
  assetId: r.assetId,
  validatedClassification: r.repairEligibilityGroup,
  independentVerdict: r.independentVerdict,
  opusFailureJustified: r.opusFailureJustified,
  auditExplanation: r.explanation,
  repairFeedback: r.repairFeedback,
  originalOpusVerdict: r.originalOpusVerdict,
}));
writeFileSync(join(campaignDir, "dashboard-audit-overlay.json"), JSON.stringify({ summary, assets: enriched }, null, 2));

console.log(JSON.stringify({ campaignDir, summary }, null, 2));