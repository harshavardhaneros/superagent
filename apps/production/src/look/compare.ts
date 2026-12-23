import { CANONICAL_PORTRAIT_COMPOSITION, DESIGN_OPTIONS, designOptionsFor } from "../prompts/recipes.ts";
import type { Character } from "../schemas.ts";

export interface CandidateRow {
  assetId: string;
  designOptionId: string;
  prompt: string;
  width: number;
  height: number;
  qcStatus: string;
  productionEligible?: boolean;
}

export interface CandidateComparison {
  authority: "human";
  recommendedAssetId: string;
  eligibleAssetId: string | null;
  productionSelection: false;
  note: string;
  rows: Array<CandidateRow & { reasons: string[]; comparable: boolean; productionEligible: boolean }>;
}

/** Rank concepts for a person to review. QC status does not make a row eligible, and this does not approve anything. */
export function compareDesignCandidates(rows: CandidateRow[], character?: Pick<Character, "hair" | "presentation">): CandidateComparison {
  const described = rows.map((row) => {
    const option = character
      ? designOptionsFor(character).find((item) => item.id === row.designOptionId)
      : DESIGN_OPTIONS.find((item) => item.id === row.designOptionId);
    const productionEligible = row.productionEligible === true;
    const reasons: string[] = [];
    const sameFrame = row.prompt.includes(CANONICAL_PORTRAIT_COMPOSITION);
    reasons.push(sameFrame
      ? "Uses the shared head-and-shoulders framing, so it can be compared with the other options."
      : "The framing drifted, so this is not a comparable design option.");
    reasons.push(option
      ? `Varies only an unspecified design detail: ${option.label}.`
      : "No design-option id was stored.");
    if (/closer crop|three-quarter view|shoulders turned slightly/i.test(row.prompt)) {
      reasons.push("A camera crop is not a distinct design.");
    }
    reasons.push(productionEligible
      ? `QC status is ${row.qcStatus} and the eligibility check allows a production selection.`
      : `QC status is ${row.qcStatus}. That status is not a production selection.`);
    const comparable = sameFrame && Boolean(option) && rows.every((other) => other.width === row.width && other.height === row.height);
    if (!comparable) reasons.push("Image dimensions are not the same as the other candidates.");
    return { ...row, reasons, comparable, productionEligible };
  });
  const ranked = [...described].sort((a, b) => {
    if (a.productionEligible !== b.productionEligible) return a.productionEligible ? -1 : 1;
    if (a.qcStatus === "pass" && b.qcStatus !== "pass") return -1;
    if (b.qcStatus === "pass" && a.qcStatus !== "pass") return 1;
    return 0;
  });
  const recommended = ranked[0];
  if (!recommended) throw new Error("There are no candidates to compare.");
  return {
    authority: "human",
    recommendedAssetId: recommended.assetId,
    eligibleAssetId: ranked.find((row) => row.productionEligible)?.assetId ?? null,
    productionSelection: false,
    note: "Informational rank prefers production-eligible and QC-pass rows when frames match. QC pass does not approve a design, and this rank does not start the next stage.",
    rows: described,
  };
}
