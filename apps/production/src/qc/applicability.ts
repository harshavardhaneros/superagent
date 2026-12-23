import type { QcAnswer } from "../schemas.ts";

/** Mandatory item is satisfied when passed or explicitly not applicable to this asset/task. */
export function mandatoryItemSatisfied(mustPass: boolean, answer: QcAnswer): boolean {
  if (!mustPass) return true;
  if (answer === "not_applicable") return true;
  return answer === "pass";
}

/** Mandatory item blocks qualification when failed or not visible (unresolved). */
export function mandatoryItemBlocksQualification(mustPass: boolean, answer: QcAnswer): boolean {
  if (!mustPass) return false;
  return answer === "fail" || answer === "not_visible";
}

export const APPLICABILITY_GUIDANCE = `
Checklist applicability (lenient policy):
- pass: requirement is visible and met.
- fail: requirement is visible and clearly wrong.
- not_visible: requirement applies but cannot be judged from this image (angle, occlusion, framing).
- not_applicable: requirement does not apply to this task type or asset (use only when the item is on the packet but irrelevant).
Do not treat not_visible as not_applicable. Do not pass mandatory items you cannot see without answering not_visible.
`.trim();