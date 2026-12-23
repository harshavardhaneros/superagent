import type { QcVerdict } from "../schemas.ts";

export type RepairAction = "accept" | "repeat_same_request" | "revise_prompt_or_references" | "targeted_edit" | "alternative_model" | "needs_person";

export interface RepairPlan {
  action: RepairAction;
  reason: string;
  callProvider: boolean;
}

/**
 * Bounded ladder from the image QA assignment.
 * A lost or ambiguous provider response never becomes another call.
 * Steps that are not configured stop at needs_person instead of spending.
 */
export function nextRepairStep(input: {
  verdict: QcVerdict;
  completedAttempts: number;
  maxAttempts: number;
  sameRequestRepeated: boolean;
  promptRevised: boolean;
  editConfigured: boolean;
  editAttempted?: boolean;
  alternativeModelConfigured: boolean;
  alternativeAttempted?: boolean;
  responseLost: boolean;
  targetedRegenOnly?: boolean;
}): RepairPlan {
  if (input.responseLost) {
    return { action: "needs_person", reason: "An ambiguous or lost provider response is not retried.", callProvider: false };
  }
  if (input.verdict === "pass") {
    return { action: "accept", reason: "Required checks passed. This does not write an approval.", callProvider: false };
  }
  if (input.completedAttempts >= input.maxAttempts) {
    return { action: "needs_person", reason: `The attempt limit of ${input.maxAttempts} is exhausted.`, callProvider: false };
  }
  if (input.targetedRegenOnly) {
    return {
      action: "revise_prompt_or_references",
      reason: input.promptRevised ? "Final targeted regeneration from QC failures." : "First targeted regeneration from QC failures.",
      callProvider: true,
    };
  }
  if (!input.sameRequestRepeated) {
    return { action: "repeat_same_request", reason: "A clear QC failure may repeat the same request once.", callProvider: true };
  }
  if (!input.promptRevised) {
    return { action: "revise_prompt_or_references", reason: "The next repair uses a new prompt or reference set.", callProvider: true };
  }
  if (!input.editConfigured) {
    return { action: "targeted_edit", reason: "Targeted image edit is not configured, so the ladder stops before another call.", callProvider: false };
  }
  if (input.editAttempted !== true) {
    return { action: "targeted_edit", reason: "The next repair edits the picture and keeps every unspecified feature.", callProvider: true };
  }
  if (!input.alternativeModelConfigured) {
    return { action: "needs_person", reason: "No alternative model is configured, so the ladder stops.", callProvider: false };
  }
  if (input.alternativeAttempted !== true) {
    return { action: "alternative_model", reason: "The last repair step would use another model. None is authorized in this project.", callProvider: true };
  }
  return { action: "needs_person", reason: "The repair ladder is exhausted.", callProvider: false };
}

/**
 * The same ladder, with execution held by the server.
 * A plan that would call a provider stays a plan until execution is authorized
 * and the budget lock has not refused the call. This function does not generate or edit an image.
 */
export function controlledRepairStep(input: Parameters<typeof nextRepairStep>[0] & {
  executionAuthorized?: boolean;
  budgetBlocked?: boolean;
  targetedRegenOnly?: boolean;
}): RepairPlan {
  if (input.budgetBlocked) {
    return { action: "needs_person", reason: "The budget lock refused another call.", callProvider: false };
  }
  const plan = nextRepairStep(input);
  if (plan.action === "alternative_model" && !input.alternativeModelConfigured) {
    return { action: "needs_person", reason: "No alternative model is authorized.", callProvider: false };
  }
  if (plan.callProvider && input.executionAuthorized !== true) {
    return { ...plan, callProvider: false, reason: `${plan.reason} Execution is not authorized.` };
  }
  return plan;
}

/**
 * An explicit user request is one generation, not a QC-failure retry.
 * A lost provider response is not sent again. The ledger still decides whether a permitted call can spend.
 */
export function authorizeExplicitRequest(input: { responseLost?: boolean }): { allowed: boolean; reason: string } {
  if (input.responseLost) {
    return { allowed: false, reason: "An ambiguous or lost provider response is not sent again." };
  }
  return { allowed: true, reason: "The user requested this generation. The provider ledger still has to accept the call." };
}
