# QC reviewer runtime comparison

No paid call was made. No image was sent. No GPU was used. The three expressions still have stored QC `needs_person`, semantic answers `not_visible`, and pending approval. Costume stays blocked.

Recommendation: Option B. Use a dedicated Gemini text model for QC. Do not use Nano Banana 3 as the reviewer.

## Nano Banana 3

The generation client is `NanoBananaClient` in `src/providers/nano-banana.ts`. The configured model id is `gemini-nano-banana-3`. The only implemented request posts to `{apiBase}/{apiVersion}/interactions` and sets `response_format.type` to `image`. A successful response is rejected unless it contains image bytes (`no_image`). Reference images are generation inputs, not an understanding request.

Official docs separate the two jobs. Image understanding examples call `generateContent` on a text model such as `gemini-3.5-flash` and read `response.text`. Image generation examples call Nano Banana models and read an image step. The Gemini 3 guide describes Nano Banana Pro (`gemini-3-pro-image`) and Nano Banana 2 (`gemini-3.1-flash-image`) as image generation and editing. The current pricing page lists `gemini-nano-banana-2.1` and `gemini-3-pro-image` under image output prices, including $30 and $120 per million image-output tokens. This project's catalog prices `gemini-nano-banana-3` the same way: image output at $30 per million tokens.

Classification: `image_input_but_generation_only`.

The existing API key is the generation key. It was not probed. Whether that key could also call `generateContent` on a text model was not tested, because a live request is a paid call.

## Dedicated reviewer

Prepared model: `gemini-3.5-flash`.

That is the model in the current official image-understanding and Interactions getting-started examples. It accepts multiple inline images, returns text, and can be asked for JSON through `responseMimeType`. It does not use the image `response_format`.

Documented, not measured: identity comparison, mark side, expression, gaze, costume, extra people, and unwanted text. The docs describe captioning, classification, visual question answering, and object detection. They do not publish an accuracy number for this checklist. Empirical accuracy is unverified. The 85% / 15% target is not claimed.

`gemini-2.5-flash` remains a cheaper documented alternative at $0.30 input and $2.50 output per million tokens. It is not the model in the current understanding examples, so it is not the prepared default.

## Pricing used for the quote

Corrected on 15 December 2026. The earlier quote used `gemini-3.8-flash` rates. That assumption is withdrawn.

Official standard paid tier for `gemini-3.5-flash`, from https://ai.google.dev/gemini-api/docs/pricing:

- Input: $1.50 per million tokens.
- Output, including thinking tokens: $9.00 per million tokens.
- Batch and flex are lower. This pilot uses the standard `generateContent` route, so those discounts are not assumed.
- The request goes to the global Developer API host `generativelanguage.googleapis.com`. The pricing page does not add a regional multiplier for that route.

Image tokens follow the Gemini 3 media-resolution table: the default and `MEDIA_RESOLUTION_HIGH` are 1,120 tokens per image. The request does not ask for ultra-high.

The request caps `maxOutputTokens` at 2,048 and `thinkingBudget` at 512. The worst-case quote bills both, 2,560 output tokens, in case thinking is counted separately.

| Packet | Images | Text tokens assumed | Quote per call | Three calls | With 2× margin |
| --- | --- | --- | --- | --- | --- |
| Target, design, four views, two face crops | 8 | 8,000 | $0.04848 | $0.14544 | $0.29088 |

$0.29088 is under the $2 aggregate cap. Calibration is not in this budget.

Calibration was not run. A planning set of 5 seeded flaws plus 5 clean controls, 2 images each and 2000 text tokens, is about $0.033 per call and about $0.33 for ten calls. A 2× margin is about $0.66. Pilot plus that calibration margin is still under $2. A larger image set would need a new quote before it is sent.

## Integration

`src/qc/gemini-reviewer.ts` builds a `generateContent` JSON request from `buildReviewerPayload` images, quotes the ceiling, and refuses to call `fetch` unless execution is authorized and the quote stays inside $2 of prior vision spend. Timeouts, HTTP 429, and a non-JSON body fail once and are not retried. The request has no image response format and is not the Interactions generation call. The generation ledger is unchanged.

The review page states that `gemini-3.5-flash` is prepared and not authorized. It does not show invented verdicts.

## Tests

`npx tsc --noEmit` passed. Focused tests passed, 9 of 9, including an unauthorized call that never reaches `fetch`, prompt isolation, and a rate-limit or ambiguous body that is not retried.

## Pilot attempt

The corrected worst case, $0.29088, was under $2, so one request was sent. It was the neutral expression. The response did not match the checklist schema. Usage was not stored. No retry was sent, and the other two expressions were not called. Stored QC remains `needs_person`. Details are in `docs/reports/EXPRESSION_QC_DEMONSTRATION.md`.
