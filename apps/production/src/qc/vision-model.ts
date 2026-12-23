/**
 * Independent vision QC models (never Nano Banana image-generation ids).
 * Reference v2 studio pins gemini-3.1-pro-preview for text and vision.
 */
export const REFERENCE_V2_VISION_MODEL = "gemini-3.1-pro-preview";

/** Recorded on the three Aarav design QC runs (15 Dec 2026). Kept for audit comparisons only. */
export const LEGACY_AARAV_DESIGN_QC_MODEL = "gemini-3.5-flash";

export interface VisionModelPricing {
  inputUsdPerMillion: number;
  outputUsdPerMillion: number;
}

/** Standard paid tier list prices used for caps and post-hoc cost (Gemini API docs, Feb 2026). */
export const VISION_MODEL_PRICING: Record<string, VisionModelPricing> = {
  [LEGACY_AARAV_DESIGN_QC_MODEL]: { inputUsdPerMillion: 1.5, outputUsdPerMillion: 9 },
  [REFERENCE_V2_VISION_MODEL]: { inputUsdPerMillion: 2, outputUsdPerMillion: 12 },
  "gemini-2.5-flash": { inputUsdPerMillion: 0.3, outputUsdPerMillion: 2.5 },
};

export function resolveVisionQcModel(configured?: string): string {
  const model = (configured ?? process.env.EROS_VISION_QC_MODEL ?? REFERENCE_V2_VISION_MODEL).trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/.test(model)) {
    throw new Error(`EROS_VISION_QC_MODEL is not a usable model id: ${model}`);
  }
  return model;
}

export function pricingForVisionModel(model: string): VisionModelPricing {
  return VISION_MODEL_PRICING[model] ?? { inputUsdPerMillion: 2, outputUsdPerMillion: 12 };
}