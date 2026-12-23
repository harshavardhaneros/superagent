/** Mock semantic evidence aligned with v2_simple checklists and validateIndependentVerdict side rules. */
export function mockSemanticEvidenceForItem(item: string): string {
  if (
    item === "mark_side"
    || item === "identifying_marks_own_side"
    || item === "design_matches_character_brief"
    || item === "character_traits_and_marks"
    || item === "character_design_consistency"
    || item === "character_identity"
    || item === "requested_view_match"
  ) {
    return "The mark is screen-right; she faces the camera, so it is her own left. Matches card and reference.";
  }
  return "The painted sample shows the required visible fact for this checklist item.";
}

export function mockSemanticPassAnswers<T extends { item: string }>(checklist: T[]): Array<{ item: string; answer: "pass"; evidence: string; confidence: number }> {
  return checklist.map((row) => ({
    item: row.item,
    answer: "pass" as const,
    evidence: mockSemanticEvidenceForItem(row.item),
    confidence: 0.95,
  }));
}