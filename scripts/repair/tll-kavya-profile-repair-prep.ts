/**
 * Prepare Kavya profile repair packet (no generation).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { buildImageChecklist } from "../../src/qc/checklist-v2.ts";
import { buildTargetedRepairPrompt } from "../../src/qc/repair-prompt.ts";
import { qcApprovedReferences } from "../../src/qc/tll-canonical-design.ts";
import { REFERENCE_VIEW_QC_CHECKLIST_VERSION } from "../../src/qc/reference-view-semantic.ts";
import { projectFixtureSchema, qcReportSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";

const CAMPAIGN = "tll_repair_campaign_2026-12-18_audit";
const ASSET_ID = "ast_a1a06b05-368c-438f-908b-bff47b473f31";
const LIVE = "tll_full_25_opus_reqc_v2_2026-12-18_live";

const PROFILE_FEEDBACK =
  "Adjust the head orientation to match the supplied approved profile-view reference. The correction must produce the intended side view, not merely redirect the eyes. Preserve Kavya's identity, facial proportions, hairline, distinguishing marks, skin tone, clothing and overall character appearance. Use the supplied reference to guide the orientation.";

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const projectDir = store.projectDir(project.projectId);
const live = JSON.parse(readFileSync(join(projectDir, "claude-opus-reqc", LIVE, "live", `${ASSET_ID}.json`), "utf8"));
const asset = store.getAsset(project.projectId, ASSET_ID);
const refs = qcApprovedReferences(store, project.projectId, asset);
const checklist = buildImageChecklist({
  deliverableType: asset.deliverableType,
  project,
  entityCode: asset.entityCode,
  referenceView: "profile",
  references: refs,
});

const packet = {
  status: "prepared_not_executed",
  awaitingAuthorization: true,
  prerequisite: "kavya_scar_smoke_success",
  assetId: ASSET_ID,
  parentSha256: asset.sha256,
  character: asset.entityCode,
  stage: "profile",
  deliverableType: asset.deliverableType,
  expectedChecklist: REFERENCE_VIEW_QC_CHECKLIST_VERSION,
  expectedSemantic: ["requested_view_match", "character_identity"],
  originalOpusFailure: live.answers?.find((a: { item: string }) => a.item === "requested_view_match"),
  repairPrompt: PROFILE_FEEDBACK,
  references: refs.map((r) => ({ assetId: r.assetId, role: r.role })),
  workflowNote: STILL_IMAGE_REPAIR_POLICY_NOTE(),
};

function STILL_IMAGE_REPAIR_POLICY_NOTE(): string {
  return "Head-orientation change uses full-frame targeted regeneration via runCharacterRevision or reference-slot repair ladder; targetedPatchSupported=false (Nano Banana 3).";
}

const report = qcReportSchema.parse({
  assetId: ASSET_ID,
  verdict: "fail",
  workflowState: "clear",
  sawGenerationPrompt: false,
  checklistVersion: REFERENCE_VIEW_QC_CHECKLIST_VERSION,
  answers: live.answers.map((a: { item: string; answer: string; evidence: string; confidence?: number }) => ({
    item: a.item,
    mustPass: true,
    answer: a.answer,
    evidence: a.evidence,
    source: "visual",
    confidence: a.confidence,
  })),
  reviewer: "qc-reviewer",
  createdAt: new Date().toISOString(),
});

const { prompt } = buildTargetedRepairPrompt({ project, asset, report, checklist, references: refs });
packet.repairPrompt = prompt || PROFILE_FEEDBACK;

writeFileSync(join(projectDir, "repair-campaigns", CAMPAIGN, "kavya-profile-repair-prep.json"), JSON.stringify(packet, null, 2));
console.log(JSON.stringify({ assetId: ASSET_ID, path: "kavya-profile-repair-prep.json" }, null, 2));