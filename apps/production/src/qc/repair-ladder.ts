import type { AssetRecord, ProjectFixture, QcReport, QcVerdict, BuiltPrompt } from "../schemas.ts";
import { buildImageChecklist } from "./checklist-v2.ts";
import { actionableRepairFailures, isLowConfidenceMustPass } from "./failure-classification.ts";
import { buildTargetedRepairPrompt } from "./repair-prompt.ts";
import { readQcEvaluation } from "./enforce.ts";
import { answerIsSemanticPlaceholder } from "./observation-state.ts";
import { STILL_IMAGE_REPAIR_POLICY } from "./repair-policy.ts";
import { controlledRepairStep, type RepairAction } from "./repair.ts";
import type { RepairLadderEntry, RepairLadderRecord } from "./repair-ladder-store.ts";
import { readRepairLadder, repairSlotKeyForAsset, writeRepairLadder } from "./repair-ladder-store.ts";

export function workflowStepForRepair(action: RepairAction | "initial"): string {
  if (action === "initial") return "character_reference_sheet";
  if (action === "repeat_same_request") return "image_repair_same_request";
  if (action === "revise_prompt_or_references") return "image_repair_revised_prompt";
  if (action === "targeted_edit") return "image_repair_targeted_patch";
  return "image_repair";
}

export function correctionFromReport(
  report: QcReport,
  context?: {
    project: ProjectFixture;
    asset: AssetRecord;
    references?: import("./checklist-v2.ts").ApprovedReference[];
    projectDir?: string;
  },
): string {
  if (context) {
    const checklist = buildImageChecklist({
      deliverableType: context.asset.deliverableType,
      project: context.project,
      entityCode: context.asset.entityCode,
      expressionId: context.asset.view,
      referenceView: context.asset.deliverableType === "character_reference_sheet" ? context.asset.view : undefined,
      references: context.references ?? [],
    });
    const evaluation = context.projectDir ? readQcEvaluation(context.projectDir, context.asset.assetId) : null;
    const built = buildTargetedRepairPrompt({
      project: context.project,
      asset: context.asset,
      report,
      checklist,
      references: context.references ?? [],
      evaluation,
    });
    if (built.prompt) return built.prompt;
  }
  const failed = report.answers.filter((answer) => answer.answer === "fail" || (answer.mustPass && answer.answer === "not_visible") || isLowConfidenceMustPass(answer));
  if (!failed.length) return report.repairHint ?? "Correct every mandatory QC failure. Keep every unspecified feature.";
  return failed.map((row) => `Correct ${row.item}: ${row.evidence}`).join(" ");
}

export function definitiveQcFailure(
  report: QcReport,
  evaluation: ReturnType<typeof readQcEvaluation>,
  checklist?: ReturnType<typeof buildImageChecklist>,
): boolean {
  if (!evaluation) return false;
  if (!evaluation.semanticAvailable && report.answers.some((answer) => answerIsSemanticPlaceholder(answer.evidence))) {
    return false;
  }
  if (report.verdict === "pass") return false;
  if (checklist) {
    return actionableRepairFailures({ report, checklist, evaluation }).length > 0;
  }
  return true;
}

export function ladderPhaseAfterQc(input: {
  record: RepairLadderRecord;
  report: QcReport;
  evaluation: ReturnType<typeof readQcEvaluation>;
  authorizeRepair: boolean;
}): RepairLadderRecord {
  let record = { ...input.record, inFlight: false };
  if (input.report.verdict === "pass") {
    record.phase = "qc_passed";
    return record;
  }
  if (!definitiveQcFailure(input.report, input.evaluation)) {
    record.phase = "needs_person";
    return record;
  }
  if (!input.authorizeRepair) {
    record.phase = "studio_review_pending";
    return record;
  }
  if (record.completedAttempts >= record.maxAttempts) {
    record.phase = "repair_exhausted";
    return record;
  }
  record.phase = "repair_eligible";
  return record;
}

export function appendLadderEntry(record: RepairLadderRecord, entry: RepairLadderEntry): RepairLadderRecord {
  return {
    ...record,
    completedAttempts: entry.attemptNo,
    entries: [...record.entries, entry],
  };
}

export function buildRepairPlanFlags(record: RepairLadderRecord): {
  sameRequestRepeated: boolean;
  promptRevised: boolean;
  editAttempted: boolean;
} {
  const actions = record.entries.map((entry) => entry.repairAction);
  return {
    sameRequestRepeated: actions.includes("repeat_same_request"),
    promptRevised: actions.includes("revise_prompt_or_references"),
    editAttempted: actions.includes("targeted_edit") || actions.includes("unsupported_patch"),
  };
}

export function nextRepairPlan(input: {
  verdict: QcVerdict;
  record: RepairLadderRecord;
  responseLost: boolean;
  executionAuthorized: boolean;
}) {
  const flags = buildRepairPlanFlags(input.record);
  return controlledRepairStep({
    verdict: input.verdict === "pass" || input.verdict === "fix" ? input.verdict : "fail",
    completedAttempts: input.record.completedAttempts,
    maxAttempts: input.record.maxAttempts,
    sameRequestRepeated: flags.sameRequestRepeated,
    promptRevised: flags.promptRevised,
    editConfigured: input.record.patchSupported,
    editAttempted: flags.editAttempted,
    alternativeModelConfigured: STILL_IMAGE_REPAIR_POLICY.alternativeModelConfigured,
    responseLost: input.responseLost,
    executionAuthorized: input.executionAuthorized,
    targetedRegenOnly: STILL_IMAGE_REPAIR_POLICY.targetedRegenOnly,
  });
}

export function failedItemsFromReport(
  report: QcReport,
  checklist?: ReturnType<typeof buildImageChecklist>,
  evaluation?: ReturnType<typeof readQcEvaluation>,
): { ids: string[]; evidence: Array<{ item: string; evidence: string }> } {
  if (checklist) {
    const actionable = actionableRepairFailures({ report, checklist, evaluation: evaluation ?? null });
    return {
      ids: actionable.map((row) => row.item),
      evidence: actionable.map((row) => ({ item: row.item, evidence: row.evidence })),
    };
  }
  const failed = report.answers.filter((answer) => answer.answer === "fail" || (answer.mustPass && answer.answer === "not_visible") || isLowConfidenceMustPass(answer));
  return {
    ids: failed.map((row) => row.item),
    evidence: failed.map((row) => ({ item: row.item, evidence: row.evidence })),
  };
}

export function recordUnsupportedPatch(record: RepairLadderRecord, asset: AssetRecord, report: QcReport): RepairLadderRecord {
  const fail = failedItemsFromReport(report);
  return appendLadderEntry(
    { ...record, phase: "repair_exhausted" },
    {
      attemptNo: record.completedAttempts,
      assetId: asset.assetId,
      sha256: asset.sha256,
      repairAction: "unsupported_patch",
      qcVerdict: report.verdict === "pass" || report.verdict === "fix" || report.verdict === "fail" ? report.verdict : "fail",
      failedItemIds: fail.ids,
      failedEvidence: fail.evidence,
      at: new Date().toISOString(),
    },
  );
}

export function repairStatusLine(record: RepairLadderRecord | null): string | undefined {
  if (!record) return undefined;
  if (record.inFlight) return `QC failed — repair attempt ${record.completedAttempts + 1} of ${record.maxAttempts} in progress.`;
  if (record.phase === "repair_exhausted" || (record.phase === "needs_person" && record.completedAttempts >= record.maxAttempts)) {
    return "Automatic repair limit reached — human review required.";
  }
  if (record.phase === "qc_passed") return undefined;
  if (record.completedAttempts > 0 && record.phase === "repair_eligible") {
    return `QC failed — repair eligible (attempt ${record.completedAttempts}/${record.maxAttempts} completed).`;
  }
  return undefined;
}

export function classifyFailureKinds(project: ProjectFixture, asset: AssetRecord, report: QcReport): Record<string, string> {
  const checklist = buildImageChecklist({
    deliverableType: asset.deliverableType,
    project,
    entityCode: asset.entityCode,
    referenceView: asset.view,
    references: [],
  });
  const byId = new Map(checklist.map((row) => [row.item, row.kind]));
  const out: Record<string, string> = {};
  for (const answer of report.answers) {
    if (answer.answer !== "fail") continue;
    out[answer.item] = byId.get(answer.item) ?? "composition";
  }
  return out;
}

export function loadLadderForAsset(projectDir: string, asset: AssetRecord): RepairLadderRecord | null {
  const key = repairSlotKeyForAsset(asset as { entityCode?: string | null; view?: string | null; deliverableType: RepairLadderRecord["deliverableType"] });
  if (!key) return null;
  const legacy = readRepairLadder(projectDir, `${asset.entityCode}:${asset.view}`);
  if (legacy) return legacy;
  return readRepairLadder(projectDir, key);
}

export function saveLadder(projectDir: string, record: RepairLadderRecord): RepairLadderRecord {
  return writeRepairLadder(projectDir, record);
}

export { STILL_IMAGE_REPAIR_POLICY };