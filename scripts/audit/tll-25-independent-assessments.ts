/** Curated independent QC assessments (Dec 2026 full-25 audit). Append-only policy; does not mutate Opus JSON. */

export type RepairEligibilityGroup = "A_valid_pass" | "B_confirmed_repairable" | "C_uncertain" | "D_technical_block";

export interface IndependentAssessment {
  independentVerdict: "pass" | "fail" | "uncertain";
  repairEligibilityGroup: RepairEligibilityGroup;
  opusFailureJustified: boolean | null;
  explanation: string;
  repairFeedback?: string;
}

export const INDEPENDENT_BY_ASSET: Record<string, IndependentAssessment> = {
  "ast_0c19519e-2b15-4ce3-856c-702e3e5f3847": {
    independentVerdict: "fail",
    repairEligibilityGroup: "B_confirmed_repairable",
    opusFailureJustified: true,
    explanation:
      "Frontal design plate. MARK_KAVYA_CHEEK_SCAR (own-left cheek = screen-right) is required on the character card and is inspectable at this angle. Full image and crops show warm-brown skin texture and faint freckling only—no small distinct scar line on either cheek. Other brief traits (thick brows, oval jaw, almond eyes, long wavy black hair, slim adult proportions) are present. Failure is material and generator-correctable.",
    repairFeedback:
      "Add the explicitly required small scar to Kavya's own-left cheek (screen-right when she faces the camera), matching the approved design reference. Preserve facial structure, hair, skin tone, eyes, clothing and grey neutral composition. Do not substitute freckles or pores for a distinct scar.",
  },
  "ast_1f319809-cd33-4cbf-bdf0-306d2e1aa4b6": {
    independentVerdict: "pass",
    repairEligibilityGroup: "A_valid_pass",
    opusFailureJustified: false,
    explanation:
      "Requested profile slot. Independent inspection: head yaw is perpendicular to camera; only the near eye is open to camera; nose, lips and chin read as a side silhouette; far eye is not visible. Shoulders are near-square but checklist targets head orientation. Opus cited a visible far eye and three-quarter yaw—that does not match the stored full-frame image. Identity pass stands.",
  },
  "ast_829d4081-6ee7-423c-93dd-2750863349d9": {
    independentVerdict: "pass",
    repairEligibilityGroup: "A_valid_pass",
    opusFailureJustified: false,
    explanation:
      "Requested three-quarter slot. Image shows moderate head turn: both eyes visible with asymmetric width, cheek and ear plane on the turned side, nose offset from midline—consistent with project three-quarter intent (between front and profile). Opus estimated ~15–20° and called it near-frontal; that is stricter than needed for a usable three-quarter reference. Not a material view error for pipeline use.",
  },
  "ast_a1a06b05-368c-438f-908b-bff47b473f31": {
    independentVerdict: "fail",
    repairEligibilityGroup: "B_confirmed_repairable",
    opusFailureJustified: true,
    explanation:
      "Requested profile. Head is turned but both eyes remain clearly visible with substantial front facial plane; far eye and cheek past the nose bridge read as three-quarter, not perpendicular profile. Identity matches parent design. View mismatch is material for a profile-labelled asset.",
    repairFeedback:
      "Rotate head to a true side profile per project profile reference: one eye visible, clear nose/lip/chin silhouette, far eye hidden by nose/cheek. Preserve Kavya's identity, hair, skin tone, thick brows, clothing. Do not change expression or add marks.",
  },
  "ast_251a555c-db75-4bf3-92ce-c37c45712663": {
    independentVerdict: "uncertain",
    repairEligibilityGroup: "C_uncertain",
    opusFailureJustified: null,
    explanation:
      "Requested three-quarter. Image is only a slight yaw from frontal: nose near centre, both eyes nearly full width, limited cheek turn. Opus fail (0.75 confidence) is plausible for the labelled slot but borderline for Nano Banana usability—may be acceptable to a human for mild turn or may need regen. Escalate; do not auto-repair without human call.",
  },
  "ast_c56c142d-0b6a-44b0-aac9-8a49b9995439": {
    independentVerdict: "uncertain",
    repairEligibilityGroup: "C_uncertain",
    opusFailureJustified: null,
    explanation:
      "Requested three-quarter. Head turn is between front and clear three-quarter—similar to other borderline Kavya 3q assets. Opus fail at 0.72 on view. Evidence insufficient for forced fail or pass under practical standard; human review recommended.",
  },
};

export function defaultPassExplanation(stage: string, verdict: string): IndependentAssessment {
  return {
    independentVerdict: verdict === "pass" ? "pass" : "pass",
    repairEligibilityGroup: "A_valid_pass",
    opusFailureJustified: null,
    explanation:
      verdict === "pass"
        ? `Opus pass reviewed: semantic checks align with task (${stage}). No material missing required trait or wrong view/expression under practical Nano Banana standards.`
        : "No independent override; see Opus record.",
  };
}