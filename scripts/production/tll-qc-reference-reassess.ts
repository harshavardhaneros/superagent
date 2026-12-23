/**
 * Re-assess production Opus submissions with corrected reference handling (no new Claude calls).
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { assessStoredImage } from "../../src/qc/enforce.ts";
import { getQcPacketForAsset } from "../../src/qc/get-qc-packet-for-asset.ts";
import { appendEffectiveQcCorrections, type EffectiveQcCorrection } from "../../src/qc/effective-qc-correction.ts";
import { qcApprovedReferences } from "../../src/qc/tll-canonical-design.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";

process.env.EROS_QC_CANONICAL_DESIGN_IDENTITY = "1";
const BATCH = "tll_production_full_reqc_2026-12-18_live";
const EXEC_DIR = "outputs/THE_LAST_LETTER/production-executions/tll_production_2026-12-18";

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const projectDir = store.projectDir(project.projectId);
const liveDir = join(projectDir, "claude-opus-reqc", BATCH, "live");
const subDir = join(projectDir, "qc-verdict-submissions");

interface Row {
  assetId: string;
  deliverableType: string;
  checklistVersion: string;
  submissionId: string;
  originalServerVerdict: string;
  originalWorkflowState: string | null;
  opusSemanticAnswers: Array<{ item: string; answer: string; confidence?: number }>;
  identityCheckableInPacket: boolean;
  identityCheckableOnReassess: boolean;
  reassessedVerdict: string;
  reassessedWorkflowState: string;
  correctedEffectiveVerdict: string;
  referenceAssetIds: string[];
  qcApprovedReferenceIds: string[];
  bugPattern: "reference_mismatch" | "none" | "other";
  notes: string;
}

const rows: Row[] = [];

const submissionByAsset = new Map<string, {
  submissionId: string;
  verdict: string;
  workflowState?: string;
  answers: Array<{ item: string; answer: string; evidence: string; confidence?: number }>;
}>();
for (const f of readdirSync(subDir).filter((x) => x.endsWith(".json"))) {
  const s = JSON.parse(readFileSync(join(subDir, f), "utf8")) as {
    batchId?: string;
    packetSnapshot?: { targetId?: string };
    recordedAt?: string;
    submissionId: string;
    verdict: string;
    workflowState?: string;
    answers: Array<{ item: string; answer: string; evidence: string; confidence?: number }>;
  };
  if (s.batchId !== BATCH || !s.packetSnapshot?.targetId) continue;
  const targetId = s.packetSnapshot.targetId;
  const prev = submissionByAsset.get(targetId);
  if (!prev || String(s.recordedAt ?? "").localeCompare(String(prev as { recordedAt?: string }).recordedAt ?? "") > 0) {
    submissionByAsset.set(targetId, s);
  }
}

for (const file of readdirSync(liveDir).filter((f) => f.endsWith(".json"))) {
  const live = JSON.parse(readFileSync(join(liveDir, file), "utf8")) as {
    assetId: string;
    verdict?: string;
    workflowState?: string;
    submissionId?: string;
  };
  const asset = store.getAsset(project.projectId, live.assetId);
  const sub = submissionByAsset.get(live.assetId);
  if (!sub) continue;

  const packet = getQcPacketForAsset({
    store,
    project,
    asset,
    expressionId: asset.deliverableType === "expression_set" ? asset.view : undefined,
    referenceView: asset.deliverableType === "character_reference_sheet" ? asset.view : undefined,
    semanticReviewerMode: "claude_code_opus",
  });
  const identityItem = packet.packet.checklist.find((c) => c.item === "character_identity");
  const rawRefs = asset.referenceAssetIds;
  const approvedRefs = qcApprovedReferences(store, project.projectId, asset);

  const semanticAnswers = sub.answers
    .filter((a) => a.item !== "image_readable" && !a.item.startsWith("no_"))
    .map((a) => ({
      item: a.item,
      answer: a.answer as "pass" | "fail" | "not_visible",
      evidence: a.evidence,
      confidence: a.confidence ?? 0.85,
    }));

  const semanticFromSub = sub.answers
    .filter((a) => !["image_readable", "aspect_ratio", "not_blank", "no_unwanted_text", "no_watermark", "colour_match", "format"].includes(a.item))
    .map((a) => ({
      item: a.item,
      answer: a.answer as "pass" | "fail" | "not_visible",
      evidence: a.evidence,
      confidence: a.confidence ?? 0.85,
    }));

  let assessed: ReturnType<typeof assessStoredImage>;
  let assessedRawMismatch: ReturnType<typeof assessStoredImage>;
  try {
    assessed = assessStoredImage({
      asset,
      bytes: store.readBytes(asset),
      project,
      aspectRatio: project.filmStyle.portraitAspectRatio ?? "3:4",
      expressionId: asset.deliverableType === "expression_set" ? asset.view : undefined,
      referenceView: asset.deliverableType === "character_reference_sheet" ? asset.view : undefined,
      references: approvedRefs,
      generationPrompt: readFileSync(join(projectDir, "assets", asset.assetId, "prompt.txt"), "utf8"),
      semanticAnswers: semanticFromSub,
      semanticRuntimeReady: true,
      semanticReviewerMode: "claude_code_opus",
      allowStaleLineage: true,
    });
  } catch (error) {
    rows.push({
      assetId: live.assetId,
      deliverableType: asset.deliverableType,
      checklistVersion: packet.checklistVersion,
      submissionId: sub.submissionId,
      originalServerVerdict: sub.verdict,
      originalWorkflowState: sub.workflowState ?? null,
      opusSemanticAnswers: sub.answers.map((a) => ({ item: a.item, answer: a.answer, confidence: a.confidence })),
      identityCheckableInPacket: Boolean(identityItem?.checkable),
      identityCheckableOnReassess: Boolean(identityItem?.checkable),
      reassessedVerdict: "error",
      reassessedWorkflowState: "error",
      correctedEffectiveVerdict: sub.verdict,
      referenceAssetIds: rawRefs,
      qcApprovedReferenceIds: approvedRefs.map((r) => r.assetId),
      bugPattern: "other",
      notes: error instanceof Error ? error.message : String(error),
    });
    continue;
  }

  try {
    assessedRawMismatch = assessStoredImage({
      asset,
      bytes: store.readBytes(asset),
      project,
      aspectRatio: project.filmStyle.portraitAspectRatio ?? "3:4",
      expressionId: asset.deliverableType === "expression_set" ? asset.view : undefined,
      referenceView: asset.deliverableType === "character_reference_sheet" ? asset.view : undefined,
      references: rawRefs.map((id) => {
        const ref = store.getAsset(project.projectId, id);
        return {
          assetId: ref.assetId,
          sha256: ref.sha256,
          role: "reference" as const,
          approved: ref.approval.state === "approved",
          lineage: ref.lineage,
          deliverableType: ref.deliverableType,
          view: ref.view,
        };
      }),
      generationPrompt: readFileSync(join(projectDir, "assets", asset.assetId, "prompt.txt"), "utf8"),
      semanticAnswers: semanticFromSub,
      semanticRuntimeReady: true,
      semanticReviewerMode: "claude_code_opus",
      allowStaleLineage: true,
    });
  } catch {
    assessedRawMismatch = assessed;
  }

  const bugPattern =
    sub.verdict === "fail"
      && assessedRawMismatch.report.verdict === "fail"
      && assessed.report.verdict === "pass"
      && sub.answers.every((a) => a.answer !== "fail")
      ? "reference_mismatch"
      : sub.verdict !== assessed.report.verdict && assessed.report.verdict === "pass"
        ? "reference_mismatch"
        : "none";

  rows.push({
    assetId: live.assetId,
    deliverableType: asset.deliverableType,
    checklistVersion: packet.checklistVersion,
    submissionId: sub.submissionId,
    originalServerVerdict: sub.verdict,
    originalWorkflowState: sub.workflowState ?? live.workflowState ?? null,
    opusSemanticAnswers: sub.answers.map((a) => ({ item: a.item, answer: a.answer, confidence: a.confidence })),
    identityCheckableInPacket: Boolean(identityItem?.checkable),
    identityCheckableOnReassess: Boolean(
      getQcPacketForAsset({
        store,
        project,
        asset,
        expressionId: asset.view,
        semanticReviewerMode: "claude_code_opus",
      }).packet.checklist.find((c) => c.item === "character_identity")?.checkable,
    ),
    reassessedVerdict: assessed.report.verdict,
    reassessedWorkflowState: assessed.report.workflowState ?? "clear",
    correctedEffectiveVerdict: assessed.report.verdict,
    referenceAssetIds: rawRefs,
    qcApprovedReferenceIds: approvedRefs.map((r) => r.assetId),
    bugPattern,
    notes:
      bugPattern === "reference_mismatch"
        ? "recordIndependentQcVerdict previously assessed with raw referenceAssetIds; Opus packet used qcApprovedReferences."
        : "",
  });
}

mkdirSync(EXEC_DIR, { recursive: true });
const outPath = join(EXEC_DIR, "reference-bug-reassessments.json");
const corrections: EffectiveQcCorrection[] = rows
  .filter((r) => r.bugPattern === "reference_mismatch" && r.correctedEffectiveVerdict !== r.originalServerVerdict)
  .map((r) => ({
    correctionId: `qccorr_ref_bug_${r.assetId.replace(/-/g, "").slice(0, 20)}`,
    assetId: r.assetId,
    batchId: BATCH,
    originalSubmissionId: r.submissionId,
    originalServerVerdict: r.originalServerVerdict,
    originalWorkflowState: r.originalWorkflowState,
    correctedEffectiveVerdict: r.correctedEffectiveVerdict,
    correctedWorkflowState: r.reassessedWorkflowState,
    reason: r.notes || "Server reassessed with qcApprovedReferences aligned to Opus packet.",
    bugCode: "reference_mismatch" as const,
    preservedOpusLiveJson: true as const,
    recordedAt: new Date().toISOString(),
    evidenceRef: "reference-bug-reassessments.json",
  }));
appendEffectiveQcCorrections(projectDir, corrections);

writeFileSync(
  outPath,
  JSON.stringify(
    {
      reassessedAt: new Date().toISOString(),
      batchId: BATCH,
      preservedOriginalBatch: true,
      noNewOpusCalls: true,
      affectedReferenceMismatch: rows.filter((r) => r.bugPattern === "reference_mismatch"),
      allRows: rows,
    },
    null,
    2,
  ),
);
console.log(JSON.stringify({
  outPath,
  total: rows.length,
  referenceMismatch: rows.filter((r) => r.bugPattern === "reference_mismatch").length,
  correctedToPass: rows.filter((r) => r.correctedEffectiveVerdict === "pass" && r.originalServerVerdict === "fail").length,
}, null, 2));