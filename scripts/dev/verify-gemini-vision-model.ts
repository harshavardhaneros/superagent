import { loadConfig } from "../../src/config.ts";
import { quoteVisionReview } from "../../src/qc/gemini-reviewer.ts";
import { REFERENCE_V2_VISION_MODEL } from "../../src/qc/vision-model.ts";

const config = loadConfig();
const model = config.visionModel;
const key = config.apiKey;
if (!key) {
  console.log(JSON.stringify({ ok: false, reason: "No GEMINI_API_KEY or NANO_BANANA_API_KEY configured." }, null, 2));
  process.exit(1);
}
const base = config.apiBase.replace(/\/+$/, "");
const listUrl = `${base}/v1beta/models?pageSize=200`;
const list = await fetch(listUrl, { headers: { "x-goog-api-key": key } });
const listBody = await list.json() as { models?: Array<{ name: string; supportedGenerationMethods?: string[] }> };
const names = (listBody.models ?? []).map((entry) => entry.name?.replace(/^models\//, "") ?? "");
const found = names.includes(model);
const supportsGenerate = (listBody.models ?? []).find((entry) => entry.name?.endsWith(model))?.supportedGenerationMethods?.includes("generateContent") ?? false;
let probe: { status: number; modelVersion?: string; error?: string } | undefined;
if (found && supportsGenerate) {
  const url = `${base}/v1beta/models/${model}:generateContent`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "x-goog-api-key": key, "content-type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: 'Reply with JSON only: {"ok":true}' }] }],
      generationConfig: { responseMimeType: "application/json", maxOutputTokens: 64 },
    }),
  });
  const text = await res.text();
  probe = { status: res.status };
  try {
    const parsed = JSON.parse(text) as { modelVersion?: string; error?: { message?: string } };
    probe.modelVersion = parsed.modelVersion;
    if (!res.ok) probe.error = parsed.error?.message ?? text.slice(0, 200);
  } catch {
    probe.error = text.slice(0, 200);
  }
}
const referenceQuote = quoteVisionReview({ imageCount: 4, textTokens: 3500, model: REFERENCE_V2_VISION_MODEL });
const fourViewCeiling = referenceQuote.usd * 4;
console.log(JSON.stringify({
  configuredModel: model,
  listOk: list.ok,
  modelListed: found,
  generateContent: supportsGenerate,
  probe,
  quoteOneReferenceViewUsdCeiling: referenceQuote.usd,
  quoteFourViewsUsdCeiling: fourViewCeiling,
  pilotCapUsd: 2,
  priorDesignQcSpendUsd: 0.163254,
  headroomAfterFourCeilingUsd: 2 - 0.163254 - fourViewCeiling,
}, null, 2));