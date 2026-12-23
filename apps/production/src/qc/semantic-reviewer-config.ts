import type { PipelineConfig } from "../config.ts";

export type SemanticReviewerMode = "defer_to_agent" | "local_qwen" | "paid_agent" | "claude_code_opus";

export const DEFER_REVIEWER_CONFIG_ID = "defer_to_agent:v1";

export function parseSemanticReviewerMode(raw: string | undefined): SemanticReviewerMode {
  const value = raw?.trim().toLowerCase();
  if (value === "local_qwen" || value === "local" || value === "qwen") return "local_qwen";
  if (value === "paid_agent" || value === "paid" || value === "gemini") return "paid_agent";
  if (value === "claude_code_opus" || value === "claude_opus" || value === "claude_code") return "claude_code_opus";
  return "defer_to_agent";
}

export function resolveSemanticReviewerMode(
  config: PipelineConfig,
  options?: { live?: boolean; confirmPaid?: boolean },
): SemanticReviewerMode {
  const explicit = process.env.EROS_SEMANTIC_REVIEWER?.trim();
  const mode = parseSemanticReviewerMode(explicit);
  if (mode === "paid_agent") {
    const authorized = options?.live === true
      && options?.confirmPaid === true
      && config.allowPaidVisionQc
      && config.visionQcMode === "gemini"
      && Boolean(config.apiKey);
    return authorized ? "paid_agent" : "defer_to_agent";
  }
  if (mode === "claude_code_opus") {
    const allowed = process.env.EROS_ALLOW_CLAUDE_CODE_QC === "1";
    const authorized = allowed && (options?.live === true || options?.confirmPaid === true);
    return authorized ? "claude_code_opus" : "defer_to_agent";
  }
  return mode;
}

export function semanticReviewerConfigurationId(mode: SemanticReviewerMode, visionModel?: string): string {
  if (mode === "local_qwen") {
    return `local_cpu_qwen3vl:${process.env.EROS_QWEN_REVISION ?? "f982a07559d4a2f6c8744d840bf6fccab30eea96"}`;
  }
  if (mode === "paid_agent" && visionModel) return `paid_gemini:${visionModel}`;
  if (mode === "claude_code_opus") {
    const model = process.env.EROS_CLAUDE_QC_MODEL ?? process.env.E2E_QC_MODEL ?? "claude-opus-5-5";
    return `claude_code_opus:${model}`;
  }
  return DEFER_REVIEWER_CONFIG_ID;
}