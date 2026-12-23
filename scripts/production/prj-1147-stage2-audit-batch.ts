/** Audit Stage 2 batch submissions vs Stage 1 freeze and metadata refs. */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { PRJ_1147_APPROVED_CHARACTER_DESIGN } from "../../src/qc/prj-1147-approved-designs.ts";
import { qcCategoryToStageId } from "../../src/review/prj-1147-gallery-data.ts";

const batchId = process.argv[2] ?? "prj_1147_opus_reqc_stage_reference-views_2026-12-21_ab459f77";
const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/PRJ_1147_CALL/project.json", "utf8")));
const projectDir = store.projectDir(project.projectId);
const liveDir = join(projectDir, "claude-opus-reqc", batchId, "live");

type Row = Record<string, unknown>;
const rows: Row[] = [];

for (const f of readdirSync(liveDir).filter((x) => x.endsWith(".json"))) {
  const live = JSON.parse(readFileSync(join(liveDir, f), "utf8")) as {
    assetId: string;
    verdict?: string;
    workflowState?: string;
    answers?: Array<{ item: string; answer: string; evidence: string }>;
  };
  const asset = store.getAsset(project.projectId, live.assetId);
  const freezeId = PRJ_1147_APPROVED_CHARACTER_DESIGN[asset.entityCode];
  const metaRefs = asset.referenceAssetIds;
  const refMismatch = metaRefs.some((id) => {
    const r = store.getAsset(project.projectId, id);
    return r.deliverableType === "character_design" && r.entityCode !== asset.entityCode;
  });
  const freezeMismatch = freezeId && metaRefs.length > 0 && !metaRefs.includes(freezeId);
  const by = Object.fromEntries((live.answers ?? []).map((a) => [a.item, a]));
  const viewAns = by.requested_view_match?.answer ?? "—";
  const idAns = by.character_identity?.answer ?? "—";
  let classification = "pass";
  if (live.verdict === "pass") classification = "pass";
  else if (viewAns === "fail" && idAns === "fail") classification = "both_fail";
  else if (viewAns === "fail") classification = "orientation_fail";
  else if (idAns === "fail") classification = "identity_fail";
  else if (viewAns === "not_visible" || idAns === "not_visible" || live.workflowState === "needs_person") classification = "needs_person";
  else classification = "other_fail";

  rows.push({
    assetId: asset.assetId,
    entityCode: asset.entityCode,
    view: asset.view,
    revision: asset.revision,
    parentAssetId: asset.parentAssetId,
    freezeDesignId: freezeId,
    metadataDesignRefs: metaRefs.filter((id) => store.getAsset(project.projectId, id).deliverableType === "character_design"),
    refEntityMismatch: refMismatch,
    metadataNotUsingFreeze: freezeMismatch,
    verdict: live.verdict,
    workflowState: live.workflowState,
    viewCriterion: viewAns,
    identityCriterion: idAns,
    classification,
    orientationEvidence: by.requested_view_match?.evidence?.slice(0, 200),
    identityEvidence: by.character_identity?.evidence?.slice(0, 200),
  });
}

rows.sort((a, b) => String(a.entityCode).localeCompare(String(b.entityCode)) || String(a.view).localeCompare(String(b.view)));

const manifest = (JSON.parse(readFileSync(join(projectDir, "deliverable-manifest.json"), "utf8")) as { manifest: Array<{ entityCode: string; lookOrViewOrScene: string; qcCategory: string }> }).manifest;
const slotCount = manifest.filter((m) => qcCategoryToStageId(m.qcCategory) === "reference_views").length;

console.log(JSON.stringify({
  batchId,
  manifestSlots: slotCount,
  audited: rows.length,
  pass: rows.filter((r) => r.verdict === "pass").length,
  fail: rows.filter((r) => r.verdict === "fail").length,
  refIssues: rows.filter((r) => r.metadataNotUsingFreeze || r.refEntityMismatch).length,
  meera: rows.filter((r) => r.entityCode === "MEERA"),
  classifications: rows.reduce<Record<string, number>>((acc, r) => {
    const k = String(r.classification);
    acc[k] = (acc[k] ?? 0) + 1;
    return acc;
  }, {}),
  rows,
}, null, 2));