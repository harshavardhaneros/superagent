import { notVisibleEvidenceAcceptable } from "./not-visible-evidence.ts";

/** Claude/MCP delivery failures are not in-image not_visible. */
export function reviewerDeliveryFailureEvidence(evidence: string): boolean {
  return /\b(did not render|not rendered|failed to (load|display|fetch|open)|tool error|could not fetch|unreadable thumb|image did not load|mcp refused|base64 (text|data)|persisted to a file|cannot (view|see|inspect) (the )?image|images? (were |are )?not (visible|viewable))\b/i.test(evidence);
}

const VIEW_ORIENTATION =
  /\b(profile|front view|back view|three[- ]quarter|quarter view|side profile|faces? (the )?camera|turned away|side view|orientation|perpendicular|screen[- ]?(left|right)|nose points)\b/i;

/** requested_view_match pass must cite visible orientation (v2multi qc-verdict orientation checks). */
export function requestedViewMatchEvidenceAcceptable(answer: "pass" | "fail" | "not_visible", evidence: string): boolean {
  if (answer === "fail") return evidence.trim().length >= 8;
  if (answer === "not_visible") {
    if (reviewerDeliveryFailureEvidence(evidence)) return false;
    return notVisibleEvidenceAcceptable(evidence);
  }
  return VIEW_ORIENTATION.test(evidence);
}

export function validateSemanticEvidenceItem(
  itemId: string,
  answer: "pass" | "fail" | "not_visible",
  evidence: string,
  visualNotVisible: boolean,
): string | null {
  if (answer === "not_visible" && visualNotVisible && reviewerDeliveryFailureEvidence(evidence)) {
    return `${itemId}: not_visible must describe what is absent in the photograph, not a review-delivery failure. Fetch pictures again or report record_qc_miss.`;
  }
  if (itemId === "requested_view_match" && !requestedViewMatchEvidenceAcceptable(answer, evidence)) {
    if (answer === "pass") {
      return `${itemId}: pass requires orientation evidence (front, profile, back, three-quarter, or screen-facing detail).`;
    }
    return `${itemId}: not_visible must explain what prevents judging the requested view.`;
  }
  if (answer === "not_visible" && visualNotVisible && !notVisibleEvidenceAcceptable(evidence)) {
    return `${itemId}: not_visible must explain what prevents observation (region, framing, or occlusion).`;
  }
  return null;
}