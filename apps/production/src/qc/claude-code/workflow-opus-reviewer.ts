import type { ProjectFixture } from "../../schemas.ts";
import type { FileAssetStore } from "../../storage/fs-store.ts";
import { readEffectiveQcReport } from "../authoritative-qc.ts";
import { readQcEvaluation } from "../enforce.ts";
import { SEMANTIC_UNAVAILABLE_EVIDENCE, REVIEWER_EXECUTION_FAILED_EVIDENCE } from "../observation-state.ts";
import type { SemanticCollection } from "../semantic-reviewer.ts";
import { semanticItems } from "../semantic-reviewer.ts";
import type { WorkflowVisionReviewRequest } from "../workflow-vision-reviewer.ts";
import { runOpusImageQc } from "./run-opus-image-qc.ts";

export function createOpusWorkflowVisionReviewer(
  store: FileAssetStore,
  project: ProjectFixture,
  options?: { budgetUsd?: number; skipCache?: boolean },
): (raw: WorkflowVisionReviewRequest) => Promise<Pick<SemanticCollection, "runtimeReady" | "answers" | "instruction"> & { visionProviderCallId?: string }> {
  const budgetUsd = options?.budgetUsd ?? Number(process.env.EROS_QC_BUDGET_USD ?? process.env.EROS_PRJ_1147_QC_BUDGET_USD ?? 200);
  return async (raw) => {
    const items = semanticItems(raw.checklist);
    const instruction = `Claude Opus world_bible_qc for ${raw.asset.assetId}.`;
  let spent = 0;
    const result = await runOpusImageQc({
      store,
      project,
      assetId: raw.asset.assetId,
      persistAssetQc: true,
      budgetUsd,
      spentUsd: () => spent,
      addSpend: (usd) => { spent += usd; },
      skipCache: options?.skipCache === true,
    });
    if (!result.ok && result.blocker !== "cached_complete") {
      const detail = result.blocker ?? "Opus QC did not complete";
      return {
        runtimeReady: false,
        instruction,
        answers: items.map((item) => ({
          item: item.item,
          answer: "not_visible" as const,
          evidence: `${REVIEWER_EXECUTION_FAILED_EVIDENCE}: ${detail}`,
          confidence: 0,
        })),
      };
    }
    const projectDir = store.projectDir(project.projectId);
    const report = readEffectiveQcReport(projectDir, raw.asset.assetId)?.report;
    const evaluation = readQcEvaluation(projectDir, raw.asset.assetId);
    if (!report || !evaluation?.semanticAvailable) {
      return {
        runtimeReady: false,
        instruction,
        answers: items.map((item) => ({
          item: item.item,
          answer: "not_visible" as const,
          evidence: SEMANTIC_UNAVAILABLE_EVIDENCE,
          confidence: 0,
        })),
      };
    }
    return {
      runtimeReady: true,
      instruction,
      answers: report.answers
        .filter((a) => items.some((i) => i.item === a.item))
        .map((a) => ({
          item: a.item,
          answer: a.answer === "not_applicable" ? "not_visible" as const : a.answer,
          evidence: a.evidence,
          confidence: a.confidence ?? 0.85,
        })),
    };
  };
}