/**
 * Build adjudications, final inventory, cost rollup for production execution.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { analyzeCornerWatermark, cornerWatermarkV1 } from "../../src/qc/pixels.ts";
import { measureImage } from "../../src/qc/review.ts";
import { technicalChecks } from "../../src/qc/technical-v2.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { decodePng } from "../../src/image/png.ts";
import { PRODUCTION_EXECUTION_ID, PRODUCTION_REQC_BATCH } from "./tll-production-constants.ts";

const UNCERTAIN = new Set([
  "ast_251a555c-db75-4bf3-92ce-c37c45712663",
  "ast_c56c142d-0b6a-44b0-aac9-8a49b9995439",
]);

const ADJUDICATIONS = [
  {
    assetId: "ast_1f319809-cd33-4cbf-bdf0-306d2e1aa4b6",
    historicalOpusVerdict: "fail",
    adjudicatedVerdict: "pass",
    basis: "independent_visual_audit",
    note: "Stored full frame shows true profile (one eye, side silhouette). Historical Opus fail retained; display verdict corrected append-only.",
  },
  {
    assetId: "ast_829d4081-6ee7-423c-93dd-2750863349d9",
    historicalOpusVerdict: "fail",
    adjudicatedVerdict: "pass",
    basis: "independent_visual_audit",
    note: "Usable three-quarter yaw for pipeline; prior Opus estimate overly strict.",
  },
];

const WATERMARK_IDS = [
  "ast_1fec3a06-8271-4556-84d4-f2dfa502a696",
  "ast_071b82de-0812-42e6-b94a-32443c48cb05",
  "ast_251a555c-db75-4bf3-92ce-c37c45712663",
];

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const projectDir = store.projectDir(project.projectId);
const execDir = join(projectDir, "production-executions", PRODUCTION_EXECUTION_ID);
mkdirSync(execDir, { recursive: true });

const dryManifest = JSON.parse(
  readFileSync(join(projectDir, "claude-opus-reqc", "tll_full_25_opus_reqc_v2_2026-12-18", "batch-manifest.json"), "utf8"),
) as { evaluations: Array<{ assetId: string; sourceSha256: string; stage: string; deliverableType: string }> };

const prodLiveDir = join(projectDir, "claude-opus-reqc", PRODUCTION_REQC_BATCH, "live");
const histLiveDir = join(projectDir, "claude-opus-reqc", "tll_full_25_opus_reqc_v2_2026-12-18_live", "live");

const adjudicationById = new Map(ADJUDICATIONS.map((a) => [a.assetId, a]));

const scar = existsSync(join(projectDir, "repair-campaigns", "tll_repair_campaign_2026-12-18_audit", "repairs", "kavya-scar-smoke-result.json"))
  ? JSON.parse(readFileSync(join(projectDir, "repair-campaigns", "tll_repair_campaign_2026-12-18_audit", "repairs", "kavya-scar-smoke-result.json"), "utf8"))
  : null;

const profile = existsSync(join(execDir, "repairs", "kavya-profile-repair-result.json"))
  ? JSON.parse(readFileSync(join(execDir, "repairs", "kavya-profile-repair-result.json"), "utf8"))
  : null;

const inventory = dryManifest.evaluations.map((ev) => {
  const asset = store.getAsset(project.projectId, ev.assetId);
  const sha = createHash("sha256").update(store.readBytes(asset)).digest("hex");
  const prod = existsSync(join(prodLiveDir, `${ev.assetId}.json`)) ? JSON.parse(readFileSync(join(prodLiveDir, `${ev.assetId}.json`), "utf8")) : null;
  const hist = existsSync(join(histLiveDir, `${ev.assetId}.json`)) ? JSON.parse(readFileSync(join(histLiveDir, `${ev.assetId}.json`), "utf8")) : null;
  const adj = adjudicationById.get(ev.assetId);
  const humanReview = UNCERTAIN.has(ev.assetId);
  let currentAcceptedAssetId = ev.assetId;
  let repairStatus = "original";
  if (ev.assetId === "ast_0c19519e-2b15-4ce3-856c-702e3e5f3847" && scar?.childAssetId) {
    repairStatus = "superseded_by_scar_child";
  }
  if (ev.assetId === "ast_a1a06b05-368c-438f-908b-bff47b473f31" && profile?.childAssetId) {
    currentAcceptedAssetId = profile.childAssetId;
    repairStatus = profile.repairStatus;
  }
  return {
    originalAssetId: ev.assetId,
    currentAcceptedAssetId,
    parentChildNote: currentAcceptedAssetId === ev.assetId ? null : `child ${currentAcceptedAssetId}`,
    sha256: sha,
    stage: ev.stage,
    historicalOpusVerdict: hist?.verdict ?? null,
    productionReqcVerdict: prod?.verdict ?? null,
    adjudicatedVerdict: adj?.adjudicatedVerdict ?? null,
    effectiveVerdict: adj?.adjudicatedVerdict ?? prod?.verdict ?? hist?.verdict,
    humanReviewRequired: humanReview,
    repairStatus,
    productionCostUsd: prod?.cost?.totalActualUsd ?? null,
  };
});

const watermark = WATERMARK_IDS.map((id) => {
  const asset = store.getAsset(project.projectId, id);
  const bytes = store.readBytes(asset);
  const measured = measureImage(bytes, asset.mimeType);
  return {
    assetId: id,
    v2: measured.watermark,
    detectorVersion: measured.watermarkDetectorVersion,
    technical: technicalChecks({ measured, aspectRatio: "3:4", sceneMean: null }).filter((t) => t.result === "fail").map((t) => t.item),
    historicalLive: existsSync(join(histLiveDir, `${id}.json`)) ? JSON.parse(readFileSync(join(histLiveDir, `${id}.json`), "utf8")).verdict : null,
  };
});

let prodQcTotal = 0;
if (existsSync(prodLiveDir)) {
  for (const f of readdirSync(prodLiveDir).filter((x) => x.endsWith(".json"))) {
    const j = JSON.parse(readFileSync(join(prodLiveDir, f), "utf8")) as { cost?: { totalActualUsd?: number } };
    prodQcTotal += j.cost?.totalActualUsd ?? 0;
  }
}

writeFileSync(join(execDir, "adjudications.json"), JSON.stringify({ adjudicatedAt: new Date().toISOString(), items: ADJUDICATIONS }, null, 2));
writeFileSync(
  join(execDir, "final-asset-inventory.json"),
  JSON.stringify({
    productionExecutionId: PRODUCTION_EXECUTION_ID,
    inventory,
    scarRepairChild: scar,
    profileRepairChild: profile,
    uncertainAssets: [...UNCERTAIN],
    watermarkVerification: watermark,
  }, null, 2),
);
writeFileSync(
  join(execDir, "cost-rollup.json"),
  JSON.stringify({
    productionReqcOpusUsd: prodQcTotal,
    scarRepairLifecycleUsd: scar?.totalLifecycleCostUsd ?? null,
    profileRepairLifecycleUsd: profile?.totalLifecycleCostUsd ?? null,
  }, null, 2),
);

const counts = {
  productionReqcPass: inventory.filter((i) => i.productionReqcVerdict === "pass").length,
  productionReqcFail: inventory.filter((i) => i.productionReqcVerdict === "fail").length,
  effectivePass: inventory.filter((i) => i.effectiveVerdict === "pass" && !i.humanReviewRequired).length,
  humanReview: inventory.filter((i) => i.humanReviewRequired).length,
};
console.log(JSON.stringify({ execDir, counts }, null, 2));