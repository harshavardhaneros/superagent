import type { VisualAnswer, VisualInspection } from "./review.ts";

export interface SemanticAvailability {
  available: boolean;
  endpoint: string | null;
  model: string | null;
  paid: false;
  inspectedImages: false;
  reason: string;
  modelsSeen: string[];
}

export interface OllamaTagModel {
  name: string;
  capabilities?: string[];
}

/**
 * Asks the local Ollama server which models are installed.
 * A text model is not used. No image is posted unless a model advertises vision.
 */
export async function probeOllamaVision(fetchImpl: typeof fetch = fetch, endpoint = "http://127.0.0.1:11434"): Promise<SemanticAvailability> {
  let payload: { models?: OllamaTagModel[] };
  try {
    const response = await fetchImpl(`${endpoint}/api/tags`);
    if (!response.ok) {
      return unavailable(endpoint, `Ollama returned HTTP ${response.status}.`);
    }
    payload = await response.json() as { models?: OllamaTagModel[] };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Ollama could not be reached.";
    return unavailable(null, message);
  }
  const models = payload.models ?? [];
  const names = models.map((model) => model.name);
  const vision = models.filter((model) => (model.capabilities ?? []).includes("vision"));
  if (!vision.length) {
    return {
      available: false,
      endpoint,
      model: null,
      paid: false,
      inspectedImages: false,
      reason: names.length
        ? `Ollama is running, but none of the installed models advertise vision: ${names.join(", ")}.`
        : "Ollama is running, but no models are installed.",
      modelsSeen: names,
    };
  }
  return {
    available: true,
    endpoint,
    model: vision[0]!.name,
    paid: false,
    inspectedImages: false,
    reason: `A local vision model is installed: ${vision[0]!.name}. It was not invoked by this probe.`,
    modelsSeen: names,
  };
}

function unavailable(endpoint: string | null, reason: string): SemanticAvailability {
  return { available: false, endpoint, model: null, paid: false, inspectedImages: false, reason, modelsSeen: [] };
}

/** Semantic items stay not_visible when no image-understanding model has seen the pixels. */
export function unavailableSemanticInspector(input: VisualInspection): VisualAnswer[] {
  return input.items
    .filter((item) => item.kind !== "technical")
    .map((item) => ({
      item: item.item,
      answer: "not_visible" as const,
      confidence: 0,
      evidence: "No image-understanding reviewer is connected, so this semantic check was not judged from the picture.",
    }));
}
