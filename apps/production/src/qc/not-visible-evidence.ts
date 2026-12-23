/** Visual not_visible must explain what prevents observation — not a reviewer outage. */
export function notVisibleEvidenceAcceptable(evidence: string): boolean {
  const text = evidence.trim();
  if (text.length < 16) return false;
  const explains =
    /\b(not visible|outside the frame|off[- ]frame|obscured|cropped out|cannot see|cannot inspect|too small|resolution|lighting|shadow|hair covers|turned away|back view|not shown)\b/i.test(text)
    || /\b(screen[- ]?(left|right)|own[- ]?(left|right))\b/i.test(text);
  return explains;
}