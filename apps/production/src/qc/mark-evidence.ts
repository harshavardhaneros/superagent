/** Screen-side wording in reviewer evidence (aligned with Module 2 QC v2 patterns). */
const SCREEN_SIDE = /\b(?:screen[\s-]?(?:left|right)|image[\s-]?(?:left|right)|viewer[\s-]?(?:left|right)|(?:left|right)\s+(?:side|half|edge|third|cheek|eye)\s+of\s+(?:the\s+)?(?:frame|picture|screen|image|face))\b/i;

/** Own-side wording in reviewer evidence. */
const OWN_SIDE = /\bown[\s-]?(?:left|right)\b|\b(?:his|her|their)\s+(?:own\s+)?(?:left|right)\b/i;

const ORIENTATION_UNCLEAR = /\b(?:orientation|facing|unclear|ambiguous|cannot\s+(?:reliably\s+)?(?:tell|see|judge|establish|be\s+inspected)|not\s+(?:enough|sufficient)\s+evidence|resolution|too\s+(?:small|dark|blurred)|obscured|hidden|cropped|could not be inspected)\b/i;

/** Back or non-face views where an eyebrow scar cannot be inspected. */
const FACE_NOT_VISIBLE = /\b(?:face\s+(?:is\s+)?not\s+visible|from\s+(?:the\s+)?back|back\s+view|from\s+behind|not\s+visible\s+from\s+this\s+angle|cannot\s+be\s+evaluated|scar\s+cannot)\b/i;

const SEMANTIC_DISCONNECTED = /(?:No image-understanding reviewer is connected|reviewer is not connected)/i;

/** When model mark_side wording fails contract, keep other checklist answers; mark_side becomes certified not_visible. */
export function markSideUncertifiedEvidence(reason: string, modelAnswer: string, modelEvidence: string): string {
  const raw = modelEvidence.trim().slice(0, 160);
  return `Cannot establish screen-side and own-side from reviewer evidence (${reason}). Uncertified model answer was ${modelAnswer}: ${raw}`.slice(0, 300);
}

export function markSideEvidenceAcceptable(answer: "pass" | "fail" | "not_visible", evidence: string): { ok: true } | { ok: false; reason: string } {
  const ev = evidence.trim();
  if (ev.length < 8) return { ok: false, reason: "mark_side evidence is too short." };
  if (answer === "not_visible") {
    if (SEMANTIC_DISCONNECTED.test(ev) || ORIENTATION_UNCLEAR.test(ev) || SCREEN_SIDE.test(ev) || FACE_NOT_VISIBLE.test(ev) || /\bdoes not show\b/i.test(ev)) return { ok: true };
    return { ok: false, reason: "mark_side not_visible must explain why the eyebrow region or anatomical side cannot be certified." };
  }
  if (!(SCREEN_SIDE.test(ev) && OWN_SIDE.test(ev))) {
    return { ok: false, reason: "mark_side pass or fail must name screen-side and own-side in the evidence." };
  }
  if (answer === "pass" && /\bno scar\b|\bnot visible\b|\babsent\b/i.test(ev)) {
    return { ok: false, reason: "mark_side pass cannot claim the scar is absent." };
  }
  return { ok: true };
}

/** True when reviewer evidence claims a scar and also claims it cannot be certified in the same sentence. */
export function markSideEvidenceContradictory(evidence: string): boolean {
  const ev = evidence.trim();
  const claimsScar = /\bscar\b/i.test(ev) && /\bvisible\b/i.test(ev);
  const claimsAbsent = /\b(?:not visible|no scar|absent|cannot be (?:seen|certified)|outside the frame)\b/i.test(ev);
  const wrongSideInView = /\bown-left side\b/i.test(ev) && /\bprofile\b/i.test(ev);
  return (claimsScar && claimsAbsent) || wrongSideInView;
}