import type { AssetRecord, BuiltPrompt, ProjectFixture, QcReport } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { buildImageChecklist } from "./checklist-v2.ts";
import { buildTargetedRepairPrompt } from "./repair-prompt.ts";
import { prj1147ApprovedDesignAssetId } from "./prj-1147-approved-designs.ts";
import { prj1147Stage1DesignApproved } from "./prj-1147-reference-view-validation.ts";
import { qcApprovedReferences } from "./tll-canonical-design.ts";
import { readQcEvaluation } from "./enforce.ts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildReferenceSheetPrompt } from "../prompts/recipes.ts";
import { generateOnce, persistResponse, type WorkflowDeps } from "../workflows/run.ts";

export interface Stage2OpusFailureEvidence {
  assetId: string;
  verdict: "fail";
  answers: Array<{ item: string; answer: "pass" | "fail" | "not_visible"; evidence: string; confidence?: number }>;
}

export interface Stage2RepairPlan {
  parentAssetId: string;
  entityCode: string;
  view: string;
  freezeDesignAssetId: string;
  failedCriteria: string[];
  repairPrompt: string;
  preserveItems: string[];
  blockedReason?: string;
}

export function planPrj1147Stage2EvidenceRepair(input: {
  store: FileAssetStore;
  project: ProjectFixture;
  failure: Stage2OpusFailureEvidence;
}): Stage2RepairPlan {
  const asset = input.store.getAsset(input.project.projectId, input.failure.assetId);
  const freezeDesignAssetId = prj1147ApprovedDesignAssetId(asset.entityCode) ?? "";
  if (!freezeDesignAssetId || !prj1147Stage1DesignApproved(input.store, input.project, freezeDesignAssetId)) {
    return {
      parentAssetId: asset.assetId,
      entityCode: asset.entityCode,
      view: asset.view ?? "front",
      freezeDesignAssetId,
      failedCriteria: [],
      repairPrompt: "",
      preserveItems: [],
      blockedReason: `Stage 1 frozen identity reference missing or not approved for ${asset.entityCode}.`,
    };
  }
  const byItem = Object.fromEntries(input.failure.answers.map((a) => [a.item, a]));
  const viewFail = byItem.requested_view_match?.answer === "fail";
  const idFail = byItem.character_identity?.answer === "fail";
  if (!viewFail && !idFail) {
    return {
      parentAssetId: asset.assetId,
      entityCode: asset.entityCode,
      view: asset.view ?? "front",
      freezeDesignAssetId,
      failedCriteria: [],
      repairPrompt: "",
      preserveItems: [],
      blockedReason: "No definite criterion FAIL — repair not eligible (NEEDS_PERSON or pass-only workflow).",
    };
  }
  const references = qcApprovedReferences(input.store, input.project.projectId, asset, input.project);
  const checklist = buildImageChecklist({
    deliverableType: asset.deliverableType,
    project: input.project,
    entityCode: asset.entityCode,
    referenceView: asset.view,
    references,
  });
  const report: QcReport = {
    assetId: asset.assetId,
    verdict: "fail",
    answers: input.failure.answers.map((row) => ({
      item: row.item,
      answer: row.answer,
      evidence: row.evidence,
      mustPass: checklist.find((c) => c.item === row.item)?.mustPass ?? true,
    })),
    reviewer: "qc-reviewer",
    sawGenerationPrompt: false,
    createdAt: new Date().toISOString(),
  };
  const evaluation = readQcEvaluation(input.store.projectDir(input.project.projectId), asset.assetId);
  const built = buildTargetedRepairPrompt({
    project: input.project,
    asset,
    report,
    checklist,
    references,
    evaluation,
  });
  return {
    parentAssetId: asset.assetId,
    entityCode: asset.entityCode,
    view: asset.view ?? "front",
    freezeDesignAssetId,
    failedCriteria: built.failedItemIds,
    repairPrompt: built.prompt,
    preserveItems: built.preserveItems,
  };
}

/** Reference order for Nano Banana: identity design first, failed view as edit_base. */
export function stage2RepairReferenceAttachments(input: {
  store: FileAssetStore;
  projectId: string;
  design: AssetRecord;
  failed: AssetRecord;
  characterName: string;
}): Array<{ assetId: string; role: BuiltPrompt["references"][number]["role"]; purpose: string; mimeType: string; bytes: Buffer }> {
  const designBytes = input.store.readBytes(input.design);
  const failedBytes = input.store.readBytes(input.failed);
  return [
    {
      assetId: input.design.assetId,
      role: "character_identity",
      purpose: `Approved Stage 1 design of ${input.characterName}. Authoritative identity reference.`,
      mimeType: input.design.mimeType,
      bytes: designBytes,
    },
    {
      assetId: input.failed.assetId,
      role: "edit_base",
      purpose: `Failed ${input.failed.view ?? "reference"} view to correct. Preserve valid traits; fix only the QC failure.`,
      mimeType: input.failed.mimeType,
      bytes: failedBytes,
    },
  ];
}

export interface Stage2EvidenceRepairResult {
  ok: boolean;
  plan: Stage2RepairPlan;
  repairPromptFull: string;
  parentAssetId: string;
  childAssetId?: string;
  providerCallId?: string;
  blockedReason?: string;
  attachmentAssetIds: string[];
}

function characterOf(project: ProjectFixture, code: string) {
  const character = project.characters.find((c) => c.code === code);
  if (!character) throw new Error(`Unknown character ${code}`);
  return character;
}

/** One targeted Nano Banana repair from Opus failure evidence (design + edit_base). */
export async function executePrj1147Stage2EvidenceRepair(input: {
  deps: WorkflowDeps;
  project: ProjectFixture;
  failure: Stage2OpusFailureEvidence;
  sourceOpusBatchId: string;
}): Promise<Stage2EvidenceRepairResult> {
  const plan = planPrj1147Stage2EvidenceRepair({
    store: input.deps.store,
    project: input.project,
    failure: input.failure,
  });
  const parent = input.deps.store.getAsset(input.project.projectId, input.failure.assetId);
  const attachmentAssetIds = [plan.freezeDesignAssetId, parent.assetId];
  if (plan.blockedReason || !plan.repairPrompt) {
    return {
      ok: false,
      plan,
      repairPromptFull: "",
      parentAssetId: parent.assetId,
      blockedReason: plan.blockedReason ?? "Repair plan empty.",
      attachmentAssetIds,
    };
  }
  const design = input.deps.store.getAsset(input.project.projectId, plan.freezeDesignAssetId);
  const character = characterOf(input.project, parent.entityCode);
  const attachments = stage2RepairReferenceAttachments({
    store: input.deps.store,
    projectId: input.project.projectId,
    design,
    failed: parent,
    characterName: character.name,
  });
  const promptRefs: BuiltPrompt["references"] = attachments.map((ref, i) => ({
    index: i + 1,
    assetId: ref.assetId,
    role: ref.role,
    purpose: ref.purpose,
  }));
  const base = buildReferenceSheetPrompt(input.project, character, input.deps.imageSize, promptRefs, [plan.view]);
  const repairPromptFull = `${base.text}\nTargeted correction: ${plan.repairPrompt}`;
  const prompt: BuiltPrompt = { ...base, text: repairPromptFull };
  const sent = attachments.map((ref) => ({
    assetId: ref.assetId,
    role: ref.role,
    purpose: ref.purpose,
    mimeType: ref.mimeType,
    bytes: ref.bytes,
  }));
  const response = await generateOnce(input.deps, input.project.projectId, prompt, sent, {
    workflowName: "prj1147-stage2-evidence-repair",
    workflowStep: "image_repair_revised_prompt",
    targetKind: "character",
    targetId: parent.entityCode,
    attemptNo: parent.revision + 1,
    characterId: parent.entityCode,
  });
  const referenceBytes = sent.map((item) => ({ assetId: item.assetId, bytes: item.bytes, purpose: item.purpose }));
  const inputs = {
    recipe: prompt.recipeId,
    view: plan.view,
    parentAssetId: parent.assetId,
    sourceOpusBatchId: input.sourceOpusBatchId,
    freezeDesignId: plan.freezeDesignAssetId,
    failedCriteria: plan.failedCriteria,
    repair: plan.repairPrompt,
  };
  const saved = await persistResponse(input.deps, response, {
    project: input.project,
    projectId: input.project.projectId,
    deliverableType: "character_reference_sheet",
    entityCode: parent.entityCode,
    prompt,
    modelId: response.modelId,
    inputs,
    revision: parent.revision + 1,
    parentAssetId: parent.assetId,
    providerCallId: response.providerCallId,
    designOptionId: design.designOptionId,
    view: plan.view,
    referenceBytes,
  });
  const child = saved.assets.at(-1);
  return {
    ok: Boolean(child),
    plan,
    repairPromptFull,
    parentAssetId: parent.assetId,
    childAssetId: child?.assetId,
    providerCallId: response.providerCallId,
    attachmentAssetIds,
  };
}

export function loadOpusFailureFromLiveBatch(input: {
  projectDir: string;
  batchId: string;
  assetId: string;
}): Stage2OpusFailureEvidence | null {
  const path = join(input.projectDir, "claude-opus-reqc", input.batchId, "live", `${input.assetId}.json`);
  try {
    const live = JSON.parse(readFileSync(path, "utf8")) as {
      assetId: string;
      verdict?: string;
      answers?: Array<{ item: string; answer: string; evidence: string; confidence?: number }>;
    };
    if (live.verdict !== "fail" || !live.answers?.length) return null;
    return {
      assetId: live.assetId,
      verdict: "fail",
      answers: live.answers.map((a) => ({
        item: a.item,
        answer: a.answer as "pass" | "fail" | "not_visible",
        evidence: a.evidence,
        confidence: a.confidence,
      })),
    };
  } catch {
    return null;
  }
}