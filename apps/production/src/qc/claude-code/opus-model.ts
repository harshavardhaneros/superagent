/** Claude Opus selection for qc-reviewer — no silent fallback to Fable/Sonnet. */

export const OPUS_MODEL_ALIASES = [
  "opus",
  "claude-opus-5-5",
  "claude-opus-4-5-20250514",
  "claude-opus-4-5",
] as const;

export const DEFAULT_OPUS_QC_MODEL = "claude-opus-5-5";

export function requestedOpusModel(env: NodeJS.ProcessEnv = process.env): string {
  const raw = (env.EROS_CLAUDE_QC_MODEL ?? env.E2E_QC_MODEL ?? DEFAULT_OPUS_QC_MODEL).trim();
  if (!raw) throw new Error("EROS_CLAUDE_QC_MODEL is empty.");
  if (!(OPUS_MODEL_ALIASES as readonly string[]).includes(raw) && !/opus/i.test(raw)) {
    throw new Error(
      `EROS_CLAUDE_QC_MODEL "${raw}" is not an allowed Opus identifier. Use one of: ${OPUS_MODEL_ALIASES.join(", ")}.`,
    );
  }
  return raw;
}

/** Fail if Claude Code init reports a non-Opus resolved model. */
export function assertOpusResolvedModel(resolved: string, requested: string): void {
  const r = resolved.trim().toLowerCase();
  if (!r.includes("opus")) {
    throw new Error(
      `Claude Code resolved model "${resolved}" is not Opus (requested ${requested}). Refusing silent fallback.`,
    );
  }
}

export function semanticReviewerConfigurationId(resolvedModel: string): string {
  return `claude_code_opus:${resolvedModel}`;
}