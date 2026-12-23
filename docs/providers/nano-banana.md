# Nano Banana provider notes

Read on **14 December 2026**. No live API call was made from this workspace. The account key was not available, so authentication and billing for our account are **not verified**.

## Sources

- [Nano Banana image generation (Gemini API)](https://ai.google.dev/gemini-api/docs/image-generation) — also published at [Google AI Studio](https://aistudio.google.com/docs/image-generation)
- [Interactions API](https://ai.google.dev/gemini-api/docs/interactions) — recommended interface for new projects; generally available as of June 2026. `generateContent` remains supported and is described there as legacy.
- [Generate images with Gemini (Gemini platform / Google Cloud)](https://docs.cloud.google.com/gemini/platform/models/capabilities/image-generation) — page updated 2026-12-11
- [Develop with Gemini Nano Banana 3](https://docs.cloud.google.com/gemini/platform/models/guides/gemini-nano-banana-3) — page updated 2026-12-11
- [Firebase AI Logic model list](https://firebase.google.com/docs/ai-logic/models) — page updated 2026-12-09

The older Eros archives defaulted to `gemini-nano-banana-2.1` through `generateContent`. That integration was not copied. Model ids below are from the pages above, read on this date.

## Model ids

| Name in the docs | Model id | Role |
| --- | --- | --- |
| Nano Banana 3 | `gemini-nano-banana-3` | Current default for new work. 1K–8K, up to 14 references. |
| Nano Banana 2.1 | `gemini-nano-banana-2.1` | Still GA. Up to 4K. |
| Nano Banana 2 | `gemini-3.1-flash-image` | Previous workhorse. Docs say to use Nano Banana 3 for new projects. |
| Nano Banana 2 Lite | `gemini-3.1-flash-lite-image` | Fastest. Not suited to multiple references. This pipeline allows only 1 reference. |
| Nano Banana Pro | `gemini-3-pro-image` | Higher reasoning. Up to 14 images, with a lower character-resemblance guidance (5). |
| Nano Banana (legacy) | `gemini-2.5-flash-image` | Legacy. This pipeline allows only 3 references. |

`NANO_BANANA_MODEL` selects the id. The default in `.env.example` is `gemini-nano-banana-3`.

## Access method used here

Gemini Developer API, Interactions API, stateless:

`POST {NANO_BANANA_API_BASE}/{NANO_BANANA_API_VERSION}/interactions`

Default URL: `https://generativelanguage.googleapis.com/v1beta/interactions`

Header: `x-goog-api-key: $NANO_BANANA_API_KEY` (`GEMINI_API_KEY` is accepted as a fallback name).

`store` is `false`, so the call does not keep a server-side interaction for `previous_interaction_id`. That avoids storing production prompts in Google’s interaction log by default. Multi-turn editing can be added later with an explicit store flag.

The request sends:

- `input`: a text block, then one image block per reference (`type`, `data` base64, `mime_type`)
- `response_format`: `type: image`, `mime_type: image/png`, `aspect_ratio`, `image_size`
- `generation_config.thinking_level`: `medium`

Not sent, because the docs say they do not control image sampling or can fail the call: `temperature`, `top_p`, `max_output_tokens`.

Vertex / Gemini platform (`aiplatform.googleapis.com`, `locations/global`, application-default credentials) is a second documented path. `NANO_BANANA_AUTH_MODE=vertex` is reserved and is not implemented until this account’s Google Cloud project is verified. Regional endpoints for Nano Banana 3 are documented to fail.

## Reference images

- Nano Banana 3, 2.1, and 3.1 Flash Image: up to 14 reference images. Character resemblance is documented for up to 4 characters, and object fidelity for up to 10 objects.
- Gemini 3 Pro Image: up to 14 total, with guidance of 5 character images and 6 high-fidelity object images.
- Legacy `gemini-2.5-flash-image`: documented as working best with up to 3 inputs. This client refuses more than 3.

If a request exceeds the limit, the client throws `reference_limit` and sends nothing. It does not drop references silently.

The prompt text must say what each image is for (`Image 1 is the approved identity...`). Asset ids of the bytes actually submitted are stored on the asset record.

## Aspect ratio and size

Preset ratios on Nano Banana 3 include `1:1`, `1:4`, `1:8`, `2:3`, `3:2`, `3:4`, `4:1`, `4:3`, `4:5`, `5:4`, `8:1`, `9:16`, `16:9`, `21:9`.

`image_size` uses an uppercase K: `1K` (default at the API when omitted), `2K`, `4K`, `8K`. Example 1K 16:9 output from the docs is 1344×756. `8K` needs `v1beta` and a client timeout of at least 300 seconds. This workspace defaults to `1K` until a spend limit is approved.

All generated images include a SynthID watermark.

## Response parsing

The client reads image blocks from `steps[]` where `type` is `model_output`, and from `output_image` when present. `thought` steps are ignored. The last remaining image is the deliverable. Text is kept as provider metadata, not as proof that the image is correct.

## Errors

| Condition | Code |
| --- | --- |
| Missing key, or paid flag not set | `not_configured` / `paid_call_blocked` |
| HTTP 401/403, `API_KEY_INVALID`, `UNAUTHENTICATED` | `auth` |
| HTTP 400 `INVALID_ARGUMENT` | `bad_request` |
| Safety / prohibited block reasons | `safety_refusal` |
| HTTP 429 `RESOURCE_EXHAUSTED` | `rate_limit` (one retry, then the error) |
| Abort timeout | `timeout` |
| HTTP 200 with no image bytes | `no_image` |
| Other HTTP failures | `provider` |

## Usage fields on the response

The Interactions guide shows image and text blocks. It does not guarantee a usage object. This client reads a usage object only when the JSON actually contains one, under `usage`, `usageMetadata`, or `usage_metadata`.

Mapped when present:

- `input_tokens` / `promptTokenCount`
- `output_tokens` / `candidatesTokenCount`
- `totalTokenCount`
- `thoughtsTokenCount`
- `promptTokensDetails[]` and `candidatesTokensDetails[]` with `modality` and `tokenCount` (`TEXT`, `IMAGE`)

If a field is absent, the ledger marks it `unavailable` and reports leave it null. The client does not invent token counts and does not display an unavailable count as zero. Google’s pricing page does not return a dollar charge in the image response. A full token split becomes `usage_calculated`. Only a person recording an invoice can set `invoice_confirmed`. Otherwise the cost stays estimated or unknown.

A timeout is not retried. The ledger row becomes `needs_reconcile`.

## Cost

Standard list prices for `gemini-nano-banana-3`, read 14 December 2026 from the [Gemini API pricing page](https://ai.google.dev/gemini-api/docs/pricing), live in `data/pricing/gemini-image.json`. See `docs/cost-tracking.md`.

- Input $1.50 / 1M tokens
- Text and thinking output $7.50 / 1M tokens
- Image output $30 / 1M tokens
- 1K 1,120 tokens, 2K 1,680, 4K 3,780, 8K 11,340

`NANO_BANANA_ESTIMATE_USD` is no longer used for charges. Paid calls still require `NANO_BANANA_ALLOW_PAID=true`, `--confirm-paid`, a budget reservation, and `NANO_BANANA_MAX_CALLS`.

## Not verified on our account

- Which model ids this key can call
- Whether the key is Gemini Developer API, Vertex, or both
- Actual HTTP error bodies for a bad key
- Invoice price per image
- Safety-filter behaviour on portrait prompts

`npm run eros -- doctor` reports configuration only. It does not call the API.
