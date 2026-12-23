import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { FileAssetStore } from "../storage/fs-store.ts";
import type { WorkflowVisionReviewRequest } from "./workflow-vision-reviewer.ts";
import { runOpusImageQc } from "./claude-code/run-opus-image-qc.ts";

export function createClaudeOpusWorkflowReviewer(store: FileAssetStore) {
  return async (input: WorkflowVisionReviewRequest) => {
    const result = await runOpusImageQc({
      store,
      project: input.project,
      assetId: input.asset.assetId,
      persistAssetQc: true,
    });
    if (!result.ok) {
      return {
        runtimeReady: false,
        answers: [],
        instruction: result.blocker ?? "Claude Opus QC session failed.",
      };
    }
    const submissionDir = join(store.projectDir(input.project.projectId), "qc-verdict-submissions");
    const files = readdirSync(submissionDir)
      .filter((f) => f.endsWith(".json") && f.includes(input.asset.assetId.slice(0, 8)))
      .sort();
    const last = files.at(-1);
    const answers = last
      ? ((JSON.parse(readFileSync(join(submissionDir, last), "utf8")) as { answers?: Array<{ item: string; answer: "pass" | "fail" | "not_visible"; evidence: string; confidence: number }> }).answers ?? [])
      : [];
    return {
      runtimeReady: answers.length > 0,
      answers,
      instruction: `Claude Code Opus independent qc-reviewer (${result.resolvedModel ?? "opus"}).`,
      claudeUsage: result.usage,
    };
  };
}