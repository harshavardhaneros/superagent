/**
 * Build the 16-item Stage 2 repair dry-run queue from an Opus live batch (no Nano spend).
 * Usage: npx tsx scripts/production/prj-1147-stage2-repair-dry-run.ts [batchId]
 */
process.env.EROS_QC_CANONICAL_DESIGN_IDENTITY = "1";

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { getQcPacketForAsset } from "../../src/qc/get-qc-packet-for-asset.ts";
import { planPrj1147Stage2EvidenceRepair } from "../../src/qc/prj-1147-stage2-evidence-repair.ts";
import { prj1147ApprovedDesignAssetId } from "../../src/qc/prj-1147-approved-designs.ts";

const batchId = process.argv[2] ?? "prj_1147_opus_reqc_stage_reference-views_2026-12-21_ab459f77";
const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/PRJ_1147_CALL/project.json", "utf8")));
const liveDir = join(store.projectDir(project.projectId), "claude-opus-reqc", batchId, "live");
if (!existsSync(liveDir)) {
  console.error(`Missing live dir for ${batchId}`);
  process.exit(1);
}

type Action = "repair_orientation" | "repair_identity" | "repair_both" | "needs_person" | "blocked_packet" | "blocked_reference" | "none_pass";

interface QueueRow {
  assetId: string;
  entityCode: string;
  view: string;
  initialVerdict: string;
  workflowState?: string;
  viewCriterion: string;
  identityCriterion: string;
  classification: Action;
  freezeDesignId: string;
  metadataParentDesignId?: string;
  packetValidation: "ok" | "blocked";
  packetBlockReason?: string;
  designImageInPacket: boolean;
  plannedAction: string;
  repairPromptPreview?: string;
  blockedReason?: string;
}

const rows: QueueRow[] = [];

for (const name of readdirSync(liveDir).filter((f) => f.endsWith(".json"))) {
  const live = JSON.parse(readFileSync(join(liveDir, name), "utf8")) as {
    assetId: string;
    verdict?: string;
    workflowState?: string;
    answers?: Array<{ item: string; answer: string; evidence: string; confidence?: number }>;
  };
  const asset = store.getAsset(project.projectId, live.assetId);
  const freezeDesignId = prj1147ApprovedDesignAssetId(asset.entityCode) ?? "";
  const metaDesign = asset.referenceAssetIds.find((id) => {
    try {
      return store.getAsset(project.projectId, id).deliverableType === "character_design";
    } catch {
      return false;
    }
  });
  const by = Object.fromEntries((live.answers ?? []).map((a) => [a.item, a]));
  const viewC = by.requested_view_match?.answer ?? "—";
  const idC = by.character_identity?.answer ?? "—";

  let packetValidation: "ok" | "blocked" = "ok";
  let packetBlockReason: string | undefined;
  let designImageInPacket = false;
  try {
    const built = getQcPacketForAsset({ store, project, asset, semanticReviewerMode: "claude_code_opus" });
    designImageInPacket = built.images.some((img) => img.label.includes("character_design"));
  } catch (error) {
    packetValidation = "blocked";
    packetBlockReason = error instanceof Error ? error.message : String(error);
  }

  let classification: Action = "none_pass";
  if (live.verdict === "pass") classification = "none_pass";
  else if (packetValidation === "blocked") classification = "blocked_packet";
  else if (!freezeDesignId) classification = "blocked_reference";
  else if (viewC === "fail" && idC === "fail") classification = "repair_both";
  else if (viewC === "fail") classification = "repair_orientation";
  else if (idC === "fail") classification = "repair_identity";
  else classification = "needs_person";

  const plan =
    classification === "repair_orientation" || classification === "repair_identity" || classification === "repair_both"
      ? planPrj1147Stage2EvidenceRepair({
          store,
          project,
          failure: {
            assetId: live.assetId,
            verdict: "fail",
            answers: (live.answers ?? []).map((a) => ({
              item: a.item,
              answer: a.answer as "pass" | "fail" | "not_visible",
              evidence: a.evidence,
              confidence: a.confidence,
            })),
          },
        })
      : null;

  let plannedAction = "No repair — asset passed.";
  if (classification === "none_pass" && live.verdict !== "pass") plannedAction = "Review: non-fail verdict classification.";
  if (classification === "needs_person") plannedAction = "Human review — no automatic Nano Banana spend.";
  if (classification === "blocked_packet") plannedAction = `Fix packet first: ${packetBlockReason}`;
  if (classification === "blocked_reference") plannedAction = "Fix Stage 1 freeze / approved design mapping.";
  if (plan?.blockedReason) {
    plannedAction = plan.blockedReason;
    classification = plan.blockedReason.includes("NEEDS_PERSON") ? "needs_person" : classification;
  }
  if (plan?.repairPrompt) {
    plannedAction = `Nano Banana evidence repair (${plan.failedCriteria.join(" + ")}) using freeze ${plan.freezeDesignAssetId}.`;
  }

  rows.push({
    assetId: asset.assetId,
    entityCode: asset.entityCode,
    view: asset.view ?? "—",
    initialVerdict: live.verdict ?? "—",
    workflowState: live.workflowState,
    viewCriterion: viewC,
    identityCriterion: idC,
    classification,
    freezeDesignId,
    metadataParentDesignId: asset.parentAssetId ?? metaDesign,
    packetValidation,
    packetBlockReason,
    designImageInPacket,
    plannedAction,
    repairPromptPreview: plan?.repairPrompt?.slice(0, 400),
    blockedReason: plan?.blockedReason,
  });
}

rows.sort((a, b) => a.entityCode.localeCompare(b.entityCode) || a.view.localeCompare(b.view));

const outDir = join(config.outputRoot, "PRJ_1147_CALL");
mkdirSync(outDir, { recursive: true });
const jsonPath = join(outDir, "STAGE_02_REPAIR_DRY_RUN_QUEUE.json");
writeFileSync(jsonPath, JSON.stringify({ batchId, generatedAt: new Date().toISOString(), rows }, null, 2));

const mdLines = [
  `# Stage 2 repair dry-run queue`,
  ``,
  `Batch: \`${batchId}\``,
  `Generated: ${new Date().toISOString()}`,
  ``,
  `| Entity | View | Verdict | View crit | Identity crit | Class | Freeze design | Packet | Planned action |`,
  `| --- | --- | --- | --- | --- | --- | --- | --- | --- |`,
  ...rows.map((r) =>
    `| ${r.entityCode} | ${r.view} | ${r.initialVerdict} | ${r.viewCriterion} | ${r.identityCriterion} | ${r.classification} | \`${r.freezeDesignId.slice(0, 12)}…\` | ${r.packetValidation}${r.designImageInPacket ? " +design" : ""} | ${r.plannedAction.replace(/\|/g, "/")} |`,
  ),
  ``,
  `## MEERA (freeze vs metadata parent)`,
  ...rows.filter((r) => r.entityCode === "MEERA").map((r) =>
    `- **${r.view}** \`${r.assetId}\`: metadata parent \`${r.metadataParentDesignId}\`, freeze \`${r.freezeDesignId}\`, class **${r.classification}**, packet **${r.packetValidation}**${r.packetBlockReason ? ` — ${r.packetBlockReason}` : ""}`,
  ),
];
const mdPath = join(outDir, "STAGE_02_REPAIR_DRY_RUN_QUEUE.md");
writeFileSync(mdPath, `${mdLines.join("\n")}\n`);

console.log(JSON.stringify({
  jsonPath,
  mdPath,
  repairEligible: rows.filter((r) => r.classification.startsWith("repair_")).length,
  needsPerson: rows.filter((r) => r.classification === "needs_person").length,
  blocked: rows.filter((r) => r.classification.startsWith("blocked")).length,
  pass: rows.filter((r) => r.classification === "none_pass").length,
}, null, 2));