/** Re-run Opus on NEEDS_PERSON slots (improved freeze packets; no Nano repair). */
process.env.EROS_ALLOW_CLAUDE_CODE_QC = "1";
process.env.EROS_CLAUDE_AUTH = process.env.EROS_CLAUDE_AUTH ?? "login";
process.env.EROS_SEMANTIC_REVIEWER = "claude_code_opus";
process.env.EROS_QC_CANONICAL_DESIGN_IDENTITY = "1";
process.env.EROS_CLAUDE_QC_SKIP_CACHE = "1";
process.env.EROS_CLAUDE_QC_BUDGET_AUTHORIZED = "1";

import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { loadConfig } from "../../src/config.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { runOpusImageQc, assertClaudeCodeReady } from "../../src/qc/claude-code/run-opus-image-qc.ts";
import { QcBudgetReservationLedger, qcReviewReserveUsd } from "../../src/qc/claude-code/qc-budget-reservation.ts";
import { computeOpusTokenCost } from "../../src/qc/claude-code/opus-pricing.ts";
import { getQcPacketForAsset } from "../../src/qc/get-qc-packet-for-asset.ts";
import { prj1147ApprovedDesignAssetId } from "../../src/qc/prj-1147-approved-designs.ts";

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/PRJ_1147_CALL/project.json", "utf8")));
const projectDir = store.projectDir(project.projectId);
const recon = JSON.parse(
  readFileSync(join(config.outputRoot, "PRJ_1147_CALL", "STAGE_02_SLOT_RECONCILIATION.json"), "utf8"),
) as { rows: Array<{ finalStatus: string; canonicalAssetId: string; entityCode: string; view: string }> };

assertClaudeCodeReady();
const batchId = `prj_1147_opus_reqc_stage_reference-views_needs_person_${new Date().toISOString().slice(0, 10)}_${randomUUID().slice(0, 8)}`;
process.env.EROS_QC_LIVE_BATCH_ID = batchId;
const ledger = new QcBudgetReservationLedger(200);
const liveDir = join(projectDir, "claude-opus-reqc", batchId, "live");
mkdirSync(liveDir, { recursive: true });
const results: unknown[] = [];

for (const row of recon.rows.filter((r) => r.finalStatus === "NEEDS_PERSON")) {
  const asset = store.getAsset(project.projectId, row.canonicalAssetId);
  const freeze = prj1147ApprovedDesignAssetId(row.entityCode);
  try {
    const built = getQcPacketForAsset({ store, project, asset, semanticReviewerMode: "claude_code_opus" });
    if (!built.images.some((i) => i.assetId === freeze)) {
      results.push({ row, ok: false, blocker: "freeze_not_in_packet" });
      continue;
    }
  } catch (e) {
    results.push({ row, ok: false, blocker: e instanceof Error ? e.message : String(e) });
    continue;
  }
  console.error(`[np-reqc] ${row.entityCode} ${row.view}`);
  const qc = await runOpusImageQc({
    store,
    project,
    assetId: asset.assetId,
    persistAssetQc: false,
    skipCache: true,
    budgetLedger: ledger,
    reviewReserveUsd: qcReviewReserveUsd(),
  });
  const subs = existsSync(join(projectDir, "qc-verdict-submissions"))
    ? readdirSync(join(projectDir, "qc-verdict-submissions"))
        .filter((f) => f.endsWith(".json"))
        .map((f) => JSON.parse(readFileSync(join(projectDir, "qc-verdict-submissions", f), "utf8")) as Record<string, unknown>)
        .filter((s) => {
          const snap = s.packetSnapshot as { targetId?: string; asset?: { sha256?: string } };
          return snap?.targetId === asset.assetId && snap?.asset?.sha256 === asset.sha256 && s.batchId === batchId;
        })
    : [];
  const sub = subs.sort((a, b) => String(b.recordedAt).localeCompare(String(a.recordedAt)))[0];
  writeFileSync(
    join(liveDir, `${asset.assetId}.json`),
    JSON.stringify({ ...qc, verdict: sub?.verdict, answers: sub?.answers, workflowState: sub?.workflowState }, null, 2),
  );
  results.push({
    entityCode: row.entityCode,
    view: row.view,
    assetId: asset.assetId,
    verdict: sub?.verdict,
    workflowState: sub?.workflowState,
    cost: computeOpusTokenCost(qc.usage).totalActualUsd,
  });
}

writeFileSync(join(projectDir, "stage2-needs-person-reqc.json"), JSON.stringify({ batchId, results }, null, 2));
console.log(JSON.stringify({ batchId, results }, null, 2));