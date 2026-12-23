/**
 * Recalculate all 32 Stage 2 slots from manifest + submissions + assets.
 */
process.env.EROS_QC_CANONICAL_DESIGN_IDENTITY = "1";

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { prj1147ApprovedDesignAssetId } from "../../src/qc/prj-1147-approved-designs.ts";
import { getQcPacketForAsset } from "../../src/qc/get-qc-packet-for-asset.ts";

const SOURCE_BATCH = "prj_1147_opus_reqc_stage_reference-views_2026-12-21_ab459f77";
const MEERA_BATCH = "prj_1147_opus_reqc_stage_reference-views_meera_corrected_2026-12-21_ccefc997";

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/PRJ_1147_CALL/project.json", "utf8")));
const projectDir = store.projectDir(project.projectId);
const submissionDir = join(projectDir, "qc-verdict-submissions");

type Sub = {
  submissionId: string;
  batchId: string | null;
  verdict: string | null;
  workflowState: string | null;
  recordedAt: string;
  answers: Array<{ item: string; answer: string; evidence: string }>;
  packetSnapshot?: { targetId?: string; asset?: { sha256?: string } };
};

function allSubs(assetId: string, sha256: string): Sub[] {
  if (!existsSync(submissionDir)) return [];
  return readdirSync(submissionDir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(join(submissionDir, f), "utf8")) as Sub)
    .filter((s) => s.packetSnapshot?.targetId === assetId && s.packetSnapshot?.asset?.sha256 === sha256)
    .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
}

function initialSub(assetId: string, sha256: string): Sub | undefined {
  return allSubs(assetId, sha256).find((s) => s.batchId === SOURCE_BATCH);
}

function bestOpusSub(assetId: string, sha256: string): Sub | undefined {
  const subs = allSubs(assetId, sha256).filter((s) => s.batchId?.includes("claude") || s.batchId?.includes("opus") || s.batchId?.includes("reqc"));
  return subs[0];
}

function pickCanonicalForSlot(entityCode: string, view: string) {
  const candidates = store
    .listAssets(project.projectId)
    .filter(
      (a) =>
        a.deliverableType === "character_reference_sheet"
        && a.entityCode === entityCode
        && a.view === view,
    );
  const sorted = [...candidates].sort((a, b) => b.revision - a.revision || String(b.createdAt).localeCompare(String(a.createdAt)));
  const withPass = sorted.filter((a) => bestOpusSub(a.assetId, a.sha256)?.verdict === "pass");
  if (withPass.length) return { canonical: withPass[0]!, all: sorted };
  return { canonical: sorted[0], all: sorted };
}

function manifestOriginal(entityCode: string, view: string) {
  const rows = store
    .listAssets(project.projectId)
    .filter(
      (a) =>
        a.deliverableType === "character_reference_sheet"
        && a.entityCode === entityCode
        && a.view === view,
    );
  const fromAb = rows.find((a) => initialSub(a.assetId, a.sha256));
  if (fromAb) return fromAb;
  return [...rows].sort((a, b) => a.revision - b.revision)[0];
}

function classifyRepair(entityCode: string, view: string, initial: Sub | undefined, canonical: Sub | undefined): string {
  if (!initial) return "blocked";
  const initFail = initial.verdict === "fail";
  const initNp = initial.workflowState === "needs_person" || initial.answers?.some((a) => a.answer === "not_visible" && a.item === "character_identity");
  if (initNp && !initFail) return "needs_person";
  if (!initFail && initial.verdict === "pass") return "initial_pass";
  const viewFail = canonical?.answers?.find((a) => a.item === "requested_view_match")?.answer === "fail";
  const idFail = canonical?.answers?.find((a) => a.item === "character_identity")?.answer === "fail";
  if (idFail && !viewFail) return "repair_identity";
  if (viewFail) return "repair_orientation";
  if (canonical?.verdict === "fail") return "repair_orientation";
  return "needs_person";
}

const manifest = JSON.parse(readFileSync(join(projectDir, "deliverable-manifest.json"), "utf8")) as {
  manifest: Array<{ entityCode: string; lookOrViewOrScene: string; qcCategory: string }>;
};
const refSlots = manifest.manifest.filter((m) => m.qcCategory === "character_reference_sheet");

const rows = refSlots.map((slot) => {
  const view = slot.lookOrViewOrScene;
  const freeze = prj1147ApprovedDesignAssetId(slot.entityCode);
  const { canonical, all } = pickCanonicalForSlot(slot.entityCode, view);
  const original = manifestOriginal(slot.entityCode, view);
  const initSub = original ? initialSub(original.assetId, original.sha256) : undefined;
  const meeraSub =
    slot.entityCode === "MEERA" && original ? allSubs(original.assetId, original.sha256).find((s) => s.batchId === MEERA_BATCH) : undefined;
  const canonSub = canonical ? bestOpusSub(canonical.assetId, canonical.sha256) : undefined;
  const latestRepairChild = all.find((a) => a.revision > (original?.revision ?? 0) && a.parentAssetId);
  let packetOk = false;
  let packetError: string | undefined;
  if (canonical) {
    try {
      const built = getQcPacketForAsset({ store, project, asset: canonical, semanticReviewerMode: "claude_code_opus" });
      packetOk = built.images.some((i) => i.assetId === freeze);
    } catch (e) {
      packetError = e instanceof Error ? e.message : String(e);
    }
  }
  const effectiveVerdict = canonSub?.verdict ?? (canonical?.qcStatus === "pass" ? "pass" : canonical?.qcStatus ?? "unknown");
  const workflowState = canonSub?.workflowState ?? canonical?.workflowState ?? null;
  const idAns = canonSub?.answers?.find((a) => a.item === "character_identity")?.answer;
  const viewAns = canonSub?.answers?.find((a) => a.item === "requested_view_match")?.answer;
  let finalStatus: "PASS" | "FAIL" | "NEEDS_PERSON" | "BLOCKED";
  if (packetError) finalStatus = "BLOCKED";
  else if (viewAns === "pass" && idAns === "pass") finalStatus = "PASS";
  else if (viewAns === "fail" || idAns === "fail") finalStatus = "FAIL";
  else if (idAns === "not_visible" || workflowState === "needs_person" || initSub?.workflowState === "needs_person") {
    finalStatus = "NEEDS_PERSON";
  } else if (effectiveVerdict === "pass") finalStatus = "PASS";
  else finalStatus = "NEEDS_PERSON";

  return {
    entityCode: slot.entityCode,
    view,
    freezeDesignId: freeze,
    originalAssetId: original?.assetId ?? null,
    originalRevision: original?.revision ?? null,
    initialVerdict: initSub?.verdict ?? null,
    initialWorkflow: initSub?.workflowState ?? null,
    initialAnswers: initSub?.answers ?? [],
    meeraCorrectedVerdict: meeraSub?.verdict ?? null,
    latestRepairChildId: latestRepairChild?.assetId ?? null,
    canonicalAssetId: canonical?.assetId ?? null,
    canonicalRevision: canonical?.revision ?? null,
    canonicalParentId: canonical?.parentAssetId ?? null,
    canonicalOpusVerdict: canonSub?.verdict ?? null,
    canonicalOpusBatch: canonSub?.batchId ?? null,
    canonicalAnswers: canonSub?.answers ?? [],
    packetOk,
    packetError,
    repairClassification: classifyRepair(slot.entityCode, view, initSub, canonSub),
    finalStatus,
    assetLineageCount: all.length,
  };
});

const counts = {
  total: rows.length,
  finalPass: rows.filter((r) => r.finalStatus === "PASS").length,
  finalFail: rows.filter((r) => r.finalStatus === "FAIL").length,
  needsPerson: rows.filter((r) => r.finalStatus === "NEEDS_PERSON").length,
  blocked: rows.filter((r) => r.finalStatus === "BLOCKED").length,
  initialPass: rows.filter((r) => r.initialVerdict === "pass").length,
  initialFail: rows.filter((r) => r.initialVerdict === "fail").length,
  repairOrientation: rows.filter((r) => r.repairClassification === "repair_orientation" && r.finalStatus === "FAIL").length,
};

const outDir = join(config.outputRoot, "PRJ_1147_CALL");
mkdirSync(outDir, { recursive: true });
const path = join(outDir, "STAGE_02_SLOT_RECONCILIATION.json");
writeFileSync(path, JSON.stringify({ generatedAt: new Date().toISOString(), counts, rows }, null, 2));
console.log(JSON.stringify({ path, counts, failSlots: rows.filter((r) => r.finalStatus === "FAIL").map((r) => `${r.entityCode}/${r.view}`) }, null, 2));