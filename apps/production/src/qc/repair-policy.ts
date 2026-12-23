/**
 * Central repair attempt policy — server-enforced; UI and agents cannot raise this.
 *
 * Ladder mapping (still images):
 * 1. Same-request retry — only when policy allows identical prompt retry (`targetedRegenOnly` disables this today).
 * 2. Revise prompt/references — `revise_prompt_or_references` + `buildTargetedRepairPrompt`.
 * 3. Targeted correction — full-frame regen when `targetedPatchSupported` is false (Nano Banana adapter).
 * 4. Alternate route — optional provider/model switch when routing policy permits (not auto-enabled here).
 * 5. Stop — `repair_exhausted` / `needs_person`; unresolved recorded for G1.
 */
/** Hard cap: an image gets at most 3 generations (first try + 2 targeted repairs). */
export const MAX_IMAGE_ATTEMPTS = 3;

/**
 * Look-dev gate policy "g1_only": a person decides only at Gate 1 (character design approval).
 * Every later stage resolves automatically: an uncertain QC answer is treated as a fail and
 * repaired, and when the attempt cap is reached the image stays "fail" (best attempt kept) instead
 * of being parked for a person.
 */
export function autoResolvesAfterGate1(
  project: { lookDevApprovalGate?: string } | undefined,
  deliverableType: string,
): boolean {
  return project?.lookDevApprovalGate === "g1_only" && deliverableType !== "character_design";
}

export function workflowStateAfterGate1<T extends { workflowState?: "needs_person" | "clear" }>(
  project: { lookDevApprovalGate?: string } | undefined,
  deliverableType: string,
  report: T,
): T {
  return autoResolvesAfterGate1(project, deliverableType) && report.workflowState === "needs_person"
    ? { ...report, workflowState: "clear" }
    : report;
}

export const STILL_IMAGE_REPAIR_POLICY = {
  /** Total image-generation attempts per asset (initial + repairs). */
  maxAttempts: Math.min(Number(process.env.EROS_REPAIR_MAX_ATTEMPTS ?? "3"), MAX_IMAGE_ATTEMPTS),
  /** When false, same-request retry is allowed once before prompt revision (see repair.ts). */
  allowSameRequestRetry: process.env.EROS_REPAIR_ALLOW_SAME_REQUEST_RETRY === "1",
  modelId: "gemini-nano-banana-3",
  visionModelId: "gemini-3.1-pro-preview",
  /** Never repeat an identical prompt; repairs use targeted regeneration only. */
  targetedRegenOnly: process.env.EROS_REPAIR_TARGETED_REGEN_ONLY !== "0",
  alternativeModelConfigured: process.env.EROS_REPAIR_ALTERNATIVE_MODEL === "1",
  /** Nano Banana 3 in this pipeline only performs full-frame generation. */
  targetedPatchSupported: false as const,
  targetedPatchReason: "Nano Banana 3 has no targeted region-edit operation in the current adapter. Full-frame targeted regeneration is used instead.",
} as const;

export type RepairLadderPhase =
  | "generated"
  | "qc_pending"
  | "qc_passed"
  | "qc_failed"
  | "repair_eligible"
  | "repair_reserved"
  | "repair_generating"
  | "repair_qc_pending"
  | "repair_exhausted"
  | "needs_person"
  | "studio_review_pending";