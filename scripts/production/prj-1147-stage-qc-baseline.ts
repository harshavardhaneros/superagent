/**
 * Phase 1–2: execution baseline + authoritative stage inventory for PRJ_1147_CALL.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { projectFixtureSchema, type AssetRecord } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { claudeOpusDryRuntime, listEligibleImageAssets } from "../../src/qc/reqc-batch.ts";
import { worldBibleQcContext } from "../../src/qc/world-bible-qc-context.ts";
import { qcCategoryToStageId } from "../../src/review/prj-1147-gallery-data.ts";

const PRESERVE_BATCHES = [
  "prj_1147_opus_reqc_corrected_2026-12-21_fa04e454",
  "prj_1147_opus_reqc_corrected_costumes_v2_2026-12-21_cc36e6e8",
  "prj_1147_opus_reqc_prop_smoke_2026-12-21_50da9331",
] as const;

const MAIN_BATCH = "prj_1147_opus_reqc_2026-12-21_345021c2";

type BatchRow = {
  batchId: string;
  manifestPath: string | null;
  liveFiles: number;
  summary: Record<string, unknown> | null;
  scope: string | null;
};

function listOpusBatches(projectDir: string): BatchRow[] {
  const root = join(projectDir, "claude-opus-reqc");
  if (!existsSync(root)) return [];
  return readdirSync(root)
    .filter((name) => name.startsWith("prj_1147_opus"))
    .sort()
    .map((batchId) => {
      const batchDir = join(root, batchId);
      const manifestPath = join(batchDir, "batch-manifest.json");
      const liveDir = join(batchDir, "live");
      const liveFiles = existsSync(liveDir)
        ? readdirSync(liveDir).filter((f) => f.endsWith(".json")).length
        : 0;
      const summaryPath = join(batchDir, "live-execution-summary.json");
      const summary = existsSync(summaryPath)
        ? (JSON.parse(readFileSync(summaryPath, "utf8")) as Record<string, unknown>)
        : null;
      const scope = existsSync(manifestPath)
        ? ((JSON.parse(readFileSync(manifestPath, "utf8")) as { scope?: string }).scope ?? null)
        : null;
      return { batchId, manifestPath: existsSync(manifestPath) ? manifestPath : null, liveFiles, summary, scope };
    });
}

function claudeSubmissionsForAsset(projectDir: string, assetId: string, sha256: string) {
  const submissionDir = join(projectDir, "qc-verdict-submissions");
  if (!existsSync(submissionDir)) return [];
  return readdirSync(submissionDir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(join(submissionDir, f), "utf8")) as Record<string, unknown>)
    .filter((s) => {
      const snap = s.packetSnapshot as { targetId?: string; asset?: { sha256?: string } } | undefined;
      return snap?.targetId === assetId && snap?.asset?.sha256 === sha256 && s.reviewerMode === "claude_code_opus";
    });
}

function pickBatchSub(subs: Record<string, unknown>[], match: (id: string | null) => boolean) {
  const sorted = [...subs].sort((a, b) => String(b.recordedAt).localeCompare(String(a.recordedAt)));
  return sorted.find((s) => match((s.batchId as string | null) ?? null)) ?? null;
}

function stageIdForAsset(asset: AssetRecord): string {
  return qcCategoryToStageId(asset.deliverableType);
}

function imageRelPath(projectDir: string, assetId: string): string | null {
  const metaPath = join(projectDir, "assets", assetId, "metadata.json");
  if (!existsSync(metaPath)) return null;
  const meta = JSON.parse(readFileSync(metaPath, "utf8")) as { fileName?: string };
  if (!meta.fileName) return null;
  return join("assets", assetId, meta.fileName);
}

process.env.EROS_ALLOW_CLAUDE_CODE_QC = "1";
process.env.EROS_CLAUDE_AUTH = process.env.EROS_CLAUDE_AUTH ?? "login";

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/PRJ_1147_CALL/project.json", "utf8")));
const projectDir = store.projectDir(project.projectId);
const runtime = claudeOpusDryRuntime();

const batches = listOpusBatches(projectDir);
const mainLive = new Set<string>();
const mainLiveDir = join(projectDir, "claude-opus-reqc", MAIN_BATCH, "live");
if (existsSync(mainLiveDir)) {
  for (const f of readdirSync(mainLiveDir).filter((x) => x.endsWith(".json"))) {
    mainLive.add(f.replace(/\.json$/, ""));
  }
}

const allCurrent = store.listAssets(project.projectId).filter((a) => a.lineage === "current");
const eligibleImages = listEligibleImageAssets(store, project.projectId);

const inventory: Array<Record<string, unknown>> = [];
for (const asset of allCurrent) {
  const stage = stageIdForAsset(asset);
  const packetId: string | null = null;
  const packetError: string | null = null;
  let reviewEligibility = "pending_stage_prep";
  let blockReason: string | null = null;
  const technicalQc: string[] = [];
  if (!asset.mimeType.startsWith("image/")) {
    reviewEligibility = "not_image";
    blockReason = "Not an image asset.";
  } else if (asset.lineage !== "current") {
    reviewEligibility = "not_current_lineage";
    blockReason = `Lineage=${asset.lineage}`;
  }
  const wb = worldBibleQcContext({ project, asset });
  const subs = claudeSubmissionsForAsset(projectDir, asset.assetId, asset.sha256);
  const historical = pickBatchSub(
    subs,
    (id) => id === MAIN_BATCH || (Boolean(id) && !id!.includes("corrected") && !id!.includes("_stage_")),
  );
  const corrected = pickBatchSub(
    subs,
    (id) => Boolean(id?.includes("corrected") || id?.includes("_stage_") || id?.includes("prop_smoke")),
  );
  const mainBatchLive = mainLive.has(asset.assetId);
  let geminiVerdict: string | null = null;
  const qcPath = join(projectDir, "assets", asset.assetId, "qc.json");
  if (existsSync(qcPath)) {
    geminiVerdict = (JSON.parse(readFileSync(qcPath, "utf8")) as { verdict?: string }).verdict ?? null;
  }

  inventory.push({
    stage,
    assetId: asset.assetId,
    entityCode: asset.entityCode,
    deliverableType: asset.deliverableType,
    view: asset.view ?? null,
    worldBibleRev: project.worldHandoffBinding.bibleRev,
    handoffId: project.worldHandoffBinding.handoffId,
    worldBibleEntity: wb.character?.code ?? wb.prop?.code ?? wb.costume?.code ?? wb.location?.code ?? asset.entityCode,
    referenceAssetIds: asset.referenceAssetIds,
    imagePath: imageRelPath(projectDir, asset.assetId),
    sha256: asset.sha256,
    technicalQc,
    reviewEligibility,
    blockReason,
    packetId,
    packetError,
    geminiVerdict,
    claudeHistorical: historical
      ? { batchId: historical.batchId, verdict: historical.verdict, submissionId: historical.submissionId }
      : null,
    claudeCorrected: corrected
      ? { batchId: corrected.batchId, verdict: corrected.verdict, submissionId: corrected.submissionId }
      : null,
    mainBatchOpusLive: mainBatchLive,
    opusReviewState: corrected
      ? "corrected_submission"
      : mainBatchLive
        ? "main_batch_live_only"
        : historical
          ? "historical_submission"
          : "unreviewed_claude",
  });
}

const byStage = new Map<string, number>();
for (const row of inventory) {
  const s = String(row.stage);
  byStage.set(s, (byStage.get(s) ?? 0) + 1);
}

const baselineMd = `# PRJ_1147_CALL — stage-by-stage QC execution baseline

Generated: ${new Date().toISOString()}

## Process inventory (Phase 1)

No \`prj-1147-opus-reqc-execute\` or \`prj1147-opus\` workers were running at inventory time. All prior batch shells have exited; completed artifacts are on disk only.

**Do not delete:** historical \`qc.json\` (Gemini), \`qc-verdict-submissions/\`, \`claude-opus-reqc/*/live/*.json\`, ledger logs.

## Opus batch registry

| Batch ID | Scope | Live JSON | Summary |
| --- | --- | ---: | --- |
${batches
  .map((b) => {
    const att = b.summary ? String(b.summary.imagesAttempted ?? b.summary.attempted ?? "—") : "—";
    const ok = b.summary ? String(b.summary.imagesSucceeded ?? b.summary.succeeded ?? "—") : "—";
    const cost = b.summary?.totalActualCostUsd != null ? `$${Number(b.summary.totalActualCostUsd).toFixed(2)}` : "—";
    const preserve = (PRESERVE_BATCHES as readonly string[]).includes(b.batchId) ? " **preserve**" : "";
    const note = b.batchId === MAIN_BATCH ? " broad pre-fix re-QC" : "";
    return `| \`${b.batchId}\` | ${b.scope ?? note ?? "—"} | ${b.liveFiles} | attempted ${att}, ok ${ok}, ${cost}${preserve} |`;
  })
  .join("\n")}

### Preserved authoritative slices

- Costume v1 (audit only): \`fa04e454\` — missing refs; do not treat fails as genuine.
- Costume v2: \`cc36e6e8\` — **8 PASS / 1 FAIL** (\`VOICE_LOOK_01\`).
- Prop smoke: \`50da9331\` — phone + cassette; correct prop identity in evidence.

### Main batch \`345021c2\`

- Manifest: **132** rows; **93** were \`ready\` at prep time.
- Executed **93** Opus reviews (~$14); **87** runner \`ok=true\`, **6** runner failures.
- Used **pre–packet-fix** prep (prop \`reference\` substring bug, prop 3:4 aspect). Costume rows here are superseded by **cc36e6e8**.

## Asset disposition summary

| Stage | Current assets |
| --- | ---: |
${[...byStage.entries()].map(([k, v]) => `| ${k} | ${v} |`).join("\n")}

| Metric | Count |
| --- | ---: |
| Current lineage assets (all types) | ${allCurrent.length} |
| Current image-eligible | ${eligibleImages.length} |
| Opus runtime on host | ${runtime.ready ? "ready" : "not ready (use stage prep for per-asset eligibility)"} |
| Awaiting stage prep | ${inventory.filter((r) => r.reviewEligibility === "pending_stage_prep").length} |
| Main-batch live JSON | ${mainLive.size} |
| Corrected/stage Claude submission | ${inventory.filter((r) => r.opusReviewState === "corrected_submission").length} |
| Unreviewed by Claude | ${inventory.filter((r) => r.opusReviewState === "unreviewed_claude").length} |

## Full per-asset inventory

Machine-readable: \`outputs/PRJ_1147_CALL/STAGE_QC_INVENTORY.json\` (${inventory.length} rows).

### Review state legend

- \`corrected_submission\` — Claude Opus submission from corrected/stage/smoke batch.
- \`main_batch_live_only\` — live JSON in \`345021c2\` but no corrected submission for this hash.
- \`historical_submission\` — older Claude submission.
- \`unreviewed_claude\` — no Claude submission for current hash.

## Expressions / storyboards / keyframes

- **Expressions:** assignment requires expression sets; manifest may still be 88-slot until regenerated — see \`requiredExpressions\` / handoff manifest code. Not generated yet.
- **Storyboards / keyframes:** no Rishi/Charith handoff inputs in repo; **do not invent scope**.

## Next execution discipline

One stage at a time; validate packets before Opus; no overlapping batches; skip assets already frozen in preserved batches when re-running the same stage.

`;

writeFileSync(join(projectDir, "STAGE_BY_STAGE_QC_EXECUTION_BASELINE.md"), baselineMd);
writeFileSync(join(projectDir, "STAGE_QC_INVENTORY.json"), JSON.stringify({ generatedAt: new Date().toISOString(), inventory }, null, 2));
console.log(JSON.stringify({ baseline: join(projectDir, "STAGE_BY_STAGE_QC_EXECUTION_BASELINE.md"), inventoryRows: inventory.length }, null, 2));