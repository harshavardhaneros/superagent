import type { DeliverableType } from "../schemas.ts";
import type { ApprovedReference } from "./checklist-v2.ts";

/** QC role string stored on ApprovedReference for checklist builders. */
export function referenceQcRole(ref: { deliverableType: DeliverableType; view?: string }, targetDeliverable: DeliverableType): string {
  if (ref.deliverableType === "character_design") return "character_identity";
  if (ref.deliverableType === "character_reference_sheet") {
    return targetDeliverable === "expression_set" ? "character_reference_view" : "character_identity";
  }
  if (ref.deliverableType === "expression_set") return "expression_reference";
  if (ref.deliverableType === "costume_reference" || ref.deliverableType === "costume_edit") return "approved_costume";
  if (ref.deliverableType === "prop_reference" || ref.deliverableType === "prop_reference_sheet") return "prop";
  if (ref.deliverableType === "location_design" || ref.deliverableType === "location_reference_sheet") return "location";
  if (ref.deliverableType === "scene_key") return "scene_key";
  if (ref.deliverableType === "user_upload") return "user_upload";
  return "reference";
}

/** v2_simple expression identity: approved design or reference sheets (not interchangeable with props/locations). */
export function expressionIdentityReferenceIds(references: ApprovedReference[]): string[] {
  return references
    .filter((r) => r.approved && r.lineage === "current")
    .filter((r) => r.deliverableType === "character_design" || r.deliverableType === "character_reference_sheet")
    .map((r) => r.assetId);
}

/** Primary sheet for expression comparison context (front, else first sheet). */
export function expressionPrimaryReferenceId(references: ApprovedReference[]): string | undefined {
  const sheets = references.filter((r) => r.approved && r.lineage === "current" && r.deliverableType === "character_reference_sheet");
  return sheets.find((s) => s.view === "front")?.assetId ?? sheets[0]?.assetId;
}