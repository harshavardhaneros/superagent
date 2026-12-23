import type { IndependentChecklistItem } from "./checklist-v2.ts";

export class SemanticAnswerValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QcVerdictRefusal";
  }
}

const GENERIC_FAIL = /^(?:fail|mismatch|does not match(?: expectation)?|costume mismatch|prop mismatch|not correct)\.?$/i;
const GENERIC_PASS = /^(?:pass|ok|looks good|matches?|correct)\.?$/i;

/** Mandatory semantic criteria must cite requirement vs observation (server-enforced schema). */
export function assertSemanticFailExplanations(
  answers: Array<{ item: string; answer: string; evidence: string }>,
  checklist: IndependentChecklistItem[],
): void {
  assertSemanticAnswerExplanations(answers, checklist);
}

export function assertSemanticAnswerExplanations(
  answers: Array<{ item: string; answer: string; evidence: string }>,
  checklist: IndependentChecklistItem[],
): void {
  const byId = new Map(checklist.map((row) => [row.item, row]));
  for (const answer of answers) {
    const row = byId.get(answer.item);
    if (!row?.mustPass || !row.checkable) continue;
    const evidence = answer.evidence.trim();
  const minLen = answer.answer === "pass" ? 16 : 12;
    if (evidence.length < minLen) {
      throw new SemanticAnswerValidationError(
        `Criterion ${answer.item} (${answer.answer}) needs criterion_id=${answer.item}, expected from checklist, observed evidence, and reason (min ${minLen} chars).`,
      );
    }
    if (answer.answer === "fail" && GENERIC_FAIL.test(evidence)) {
      throw new SemanticAnswerValidationError(`Criterion ${answer.item} failed with a generic reason; cite requirement vs observation.`);
    }
    if (answer.answer === "pass" && GENERIC_PASS.test(evidence)) {
      throw new SemanticAnswerValidationError(
        `Criterion ${answer.item} passed without specific evidence; state expected requirement, what is visible, and why it matches.`,
      );
    }
    if (
      answer.answer === "pass"
      && answer.item === "character_identity"
      && row.referenceAssetIds.length > 0
      && /text card only|no parent design|without.*design image/i.test(evidence)
    ) {
      throw new SemanticAnswerValidationError(
        `Criterion character_identity cannot pass without comparing to the attached parent design reference image.`,
      );
    }
    if (answer.answer === "not_visible" && evidence.length < 20) {
      throw new SemanticAnswerValidationError(
        `Criterion ${answer.item} is not_visible; explain which image or reference could not be inspected.`,
      );
    }
  }
}