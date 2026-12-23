/**
 * Phase A — no-cost validation for TLL 22-image Opus re-QC.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { buildGetQcPacketPayload, type ErosQcMcpContext } from "../../src/mcp/eros-qc-mcp.ts";
import { getQcPacketForAsset } from "../../src/qc/get-qc-packet-for-asset.ts";
import { qcReviewReserveUsd, QcBudgetReservationLedger } from "../../src/qc/claude-code/qc-budget-reservation.ts";
import { claudeOpusDryRuntime, historicalIntegritySnapshot } from "../../src/qc/reqc-batch.ts";
import { requestedOpusModel } from "../../src/qc/claude-code/opus-model.ts";
import { resolveTaskQcMetadata } from "../../src/qc/task-qc-registry.ts";
import { fitInsideReviewPicture, maxPxForQcPicture } from "../../src/image/review-picture.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";

const dryManifestPath = process.argv[2]
  ?? "outputs/THE_LAST_LETTER/claude-opus-reqc/tll_v2_simple_reqc_dry_2026-12-18T06-54-47-074Z_fad687de/batch-manifest.json";

const manifest = JSON.parse(readFileSync(dryManifestPath, "utf8")) as {
  batchId: string;
  projectId: string;
  integrityBefore: ReturnType<typeof historicalIntegritySnapshot>;
  evaluations: Array<{
    assetId: string;
    deliverableType: string;
    checklistVersion: string;
    expectedSemanticItems: string[];
    dryRunReady: boolean;
    status: string;
    statusReason: string;
    packetId: string;
    sourceSha256: string;
    referenceSha256: Record<string, string>;
  }>;
};

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const projectDir = store.projectDir(project.projectId);
const runtime = claudeOpusDryRuntime();
const model = requestedOpusModel(process.env);
const reserveUsd = qcReviewReserveUsd();
const eligible = manifest.evaluations.filter((e) => e.dryRunReady);
const excluded = manifest.evaluations.filter((e) => !e.dryRunReady);

const checks: Array<{ id: string; ok: boolean; detail: string }> = [];

checks.push({
  id: "inventory_eligible_22",
  ok: eligible.length === 22,
  detail: `eligible=${eligible.length} excluded=${excluded.length} total=${manifest.evaluations.length}`,
});
checks.push({
  id: "inventory_excluded_3_watermark",
  ok: excluded.length === 3 && excluded.every((e) => e.statusReason.includes("no_watermark")),
  detail: excluded.map((e) => `${e.assetId}:${e.status}`).join("; "),
});

const integrityAfter = historicalIntegritySnapshot(projectDir);
const qcStable = Object.entries(manifest.integrityBefore.qcJson).every(
  ([id, hash]) => integrityAfter.qcJson[id] === hash,
);
checks.push({ id: "historical_qc_json_unchanged", ok: qcStable, detail: qcStable ? "hashes match" : "drift detected" });

const agentPath = "plugin/eros/agents/qc-reviewer.md";
checks.push({ id: "qc_reviewer_agent", ok: existsSync(agentPath), detail: agentPath });

checks.push({ id: "model_claude_opus_55", ok: model === "claude-opus-5-5", detail: model });
checks.push({ id: "claude_runtime_for_paid", ok: runtime.ready, detail: runtime.reason || "ready" });

const assetChecks: unknown[] = [];
let allPacketsOk = true;

for (const row of eligible) {
  const asset = store.getAsset(project.projectId, row.assetId);
  const rowCheck: Record<string, unknown> = { assetId: row.assetId, ok: true, errors: [] as string[] };
  if (asset.sha256 !== row.sourceSha256) {
    rowCheck.ok = false;
    (rowCheck.errors as string[]).push("source_hash_mismatch");
  }
  const meta = resolveTaskQcMetadata(asset.deliverableType);
  if (meta.checklistVersion !== row.checklistVersion) {
    rowCheck.ok = false;
    (rowCheck.errors as string[]).push(`checklist_version_${meta.checklistVersion}_vs_${row.checklistVersion}`);
  }
  for (const [refId, hash] of Object.entries(row.referenceSha256)) {
    const ref = store.getAsset(project.projectId, refId);
    if (ref.sha256 !== hash) {
      rowCheck.ok = false;
      (rowCheck.errors as string[]).push(`ref_hash_${refId}`);
    }
  }
  const built = getQcPacketForAsset({
    store,
    project,
    asset,
    semanticReviewerMode: "defer_to_agent",
    referenceView: asset.deliverableType === "character_reference_sheet" ? asset.view : undefined,
    expressionId: asset.deliverableType === "expression_set" ? asset.view : undefined,
  });
  const semanticIds = built.checklist.filter((r) => r.checkable && r.kind !== "technical").map((r) => r.item);
  for (const item of row.expectedSemanticItems) {
    if (!semanticIds.includes(item)) {
      rowCheck.ok = false;
      (rowCheck.errors as string[]).push(`missing_semantic_${item}`);
    }
  }
  const ctx: ErosQcMcpContext = {
    store,
    project,
    reviewerMode: "claude_code_opus",
    reviewerConfigurationId: `claude_code_opus:${model}`,
    resolvedModel: model,
    persistAssetQc: false,
    answerDrafts: new Map(),
    packetImagesByTarget: new Map(),
  };
  const payload = buildGetQcPacketPayload(ctx, {
    project_id: project.projectId,
    level: "image_asset",
    target_id: asset.assetId,
  });
  let pictureBytesTotal = 0;
  for (let i = 0; i < built.images.length; i++) {
    const img = built.images[i]!;
    const copy = fitInsideReviewPicture(img.bytes, maxPxForQcPicture(img.role, img.label), "jpeg");
    if (copy.bytes.length < 100) {
      rowCheck.ok = false;
      (rowCheck.errors as string[]).push(`picture_${i}_too_small`);
    }
    pictureBytesTotal += copy.bytes.length;
  }
  rowCheck.packetId = built.packet.packetId;
  rowCheck.pictureBytesTotal = pictureBytesTotal;
  rowCheck.fetch_with = payload.fetch_with;
  if (!rowCheck.ok) allPacketsOk = false;
  assetChecks.push(rowCheck);
}

checks.push({ id: "eligible_packet_and_pictures", ok: allPacketsOk, detail: `${eligible.length} assets` });

const ledger = new QcBudgetReservationLedger(50);
const reservations = await ledger.reserve(reserveUsd);
checks.push({
  id: "budget_reservation_logic",
  ok: reservations.ok === true,
  detail: `reserveUsd=${reserveUsd} cap=50`,
});

const estimatedBatchReserve = reserveUsd * eligible.length;
const report = {
  at: new Date().toISOString(),
  dryManifestPath,
  dryManifestBatchId: manifest.batchId,
  eligibleCount: eligible.length,
  excludedCount: excluded.length,
  checks,
  phaseAPass: checks.filter((c) => c.id !== "claude_runtime_for_paid").every((c) => c.ok),
  allChecksPass: checks.every((c) => c.ok),
  paidReady: checks.every((c) => c.ok),
  assetChecks,
  costPlanning: {
    reserveUsdPerReview: reserveUsd,
    estimatedMaxReserveUsd: estimatedBatchReserve,
    note: "Set EROS_CLAUDE_QC_BUDGET_USD to authorized cap; EROS_CLAUDE_QC_BUDGET_AUTHORIZED=1 before --execute",
  },
  paidExecutionBlocked: !process.env.EROS_CLAUDE_QC_BUDGET_AUTHORIZED,
  integritySnapshotHash: createHash("sha256").update(JSON.stringify(integrityAfter)).digest("hex"),
};

console.log(JSON.stringify(report, null, 2));
process.exit(report.phaseAPass ? (runtime.ready ? 0 : 2) : 1);