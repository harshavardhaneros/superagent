# Aarav vision QC — align with reference v2 (`gemini-3.1-pro-preview`)

## Reference v2 vs this repo

| Topic | Reference v2 (`studio/apps/api`) | Aarav pipeline (before) | Aarav pipeline (now) |
| --- | --- | --- | --- |
| Provider | Google Gemini only | Gemini Developer API | Same |
| Vision model | `gemini-3.1-pro-preview` (env default) | `gemini-3.5-flash` (hard-coded) | **`gemini-3.1-pro-preview`** via `EROS_VISION_QC_MODEL` / `config.visionModel` |
| Transport | OpenAI-compatible `/v1beta/openai/` + `json_schema` | Native `generateContent` + `responseSchema` | Native `generateContent` (unchanged; same Google API, different surface than studio) |
| Generation | Not used for QC | Nano Banana 3 separate | Unchanged |
| Prompt to reviewer | Not sent (face upload QC) | Forbidden via `assertPromptAbsent` | Unchanged |
| Structured output | Zod + JSON schema | `checks[]` JSON schema | Unchanged |
| Face QC scope | Upload advice (resolution, sharpness, angle) | Character identity checklist + `mark_side` | Unchanged intent |

Design-stage Aarav QC on **15 Dec** remains historically **`gemini-3.5-flash`** in `outputs/AARAV_DEMO/qc-spend.json` — not rewritten.

## API verification (ran before any batch)

Command: `node --experimental-strip-types scripts/verify-gemini-vision-model.ts`

| Check | Result |
| --- | --- |
| `gemini-3.1-pro-preview` listed on key | **yes** |
| `generateContent` supported | **yes** |
| Probe HTTP 200 | **yes** |
| Response `modelVersion` | **`gemini-3.1-pro-preview`** |

Ceiling quote (standard tier $2 / $12 per 1M in/out, ~5 images × 4 views): **~$0.187** for four evaluations. Pilot cap **$2**; design QC spend **$0.163254**; headroom **~$1.65** before run.

## Configuration changes

| File | Change |
| --- | --- |
| `src/qc/vision-model.ts` | Model id + per-model pricing |
| `src/qc/gemini-reviewer.ts` | Configurable model, `modelVersion`, `latencyMs`, pricing-aware quotes |
| `src/config.ts` | Default `EROS_VISION_QC_MODEL` → `gemini-3.1-pro-preview` |
| `src/qc/workflow-vision-reviewer.ts` | Passes `visionModel` from config |
| `src/cli/main.ts` | Wires `config.visionModel` into workflow reviewer |
| `.env.example` | Documents `EROS_VISION_QC` + model |
| `scripts/verify-gemini-vision-model.ts` | Lists model + probe |
| `scripts/aarav-reference-vision-qc.ts` | Supplemental QC for four reference views |
| `src/qc/mark-evidence.ts`, `independent.ts` | Back-view `mark_side` not_visible + unified validation |

**Nano Banana 3** generation model untouched. **Historical** per-asset `qc.json` under `assets/*` untouched.

## Reference-view vision QC run (authorized)

Command: `node --experimental-strip-types scripts/aarav-reference-vision-qc.ts --confirm-paid-vision`

**Requested model:** `gemini-3.1-pro-preview`  
**Actual `modelVersion` (all four calls):** `gemini-3.1-pro-preview`  
**Added spend (measured from usage):** ~**$0.088** (prior design QC $0.163 + this run ≈ **$0.251** total in script accumulator; design `qc-spend.json` not modified)

| View | Asset | Latency (ms) | Cost (USD) | Verdict | `mark_side` | Notes |
| --- | --- | ---: | ---: | --- | --- | --- |
| Front | `ast_cfa448a7-…` | 13,840 | 0.0225 | **fail** | **pass** | Scar on screen-left / own-right per reviewer; another required item drove overall fail |
| Three-quarter | `ast_a81bb496-…` | 10,741 | 0.0222 | **fail** | **fail** | No certifiable scar on own-right eyebrow |
| Profile | `ast_5ee95253-…` | 11,831 | 0.0228 | **fail** | **fail** | Own-right scar not visible in this orientation |
| Back | `ast_ff249c94-…` | 11,311 | 0.0208 | **pass** | *(not checkable)* | Hair/build continuity; face-only checks omitted |

Raw responses: `outputs/AARAV_DEMO/qc-vision-raw-reference-3.1-pro/*.json`  
Summary record: `outputs/AARAV_DEMO/qc-vision-reference-gemini-3.1-pro-2026-12-15.json`

## Tests

- `npm test`: **161 pass**
- `npm run typecheck`: **clean**

## Recommendation

Pin independent visual QC to **`gemini-3.1-pro-preview`** via `EROS_VISION_QC_MODEL`, matching reference v2. Keep **flash** records as historical audit only for the three design QC calls. Use supplemental JSON + raw logs for re-runs until a deliberate, versioned QC promotion workflow replaces placeholder `qc.json` on reference views.

Expressions and costume generation were **not** started.