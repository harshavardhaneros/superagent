# Aarav studio progress — 15 December 2026

This is the record of Aarav's real images, QC, and review decisions for the day. No reference views, expressions, costume, or G1 lock were generated. No image was rejected. Usage-calculated amounts are rate-card math from stored token counts. None of them is an invoice charge.

## What is selected now

All three designs are pending again. The studio selection of Fuller natural brows was cleared on request so a new approval can be made from the start. The earlier approval remains in `outputs/AARAV_DEMO/review-audit.jsonl`. Clearing it did not delete the image, the QC result, or any ledger row.

The page at http://127.0.0.1:4173/aarav is live. Approving **Part off his own right** starts the four reference views. Approving either QC-fail design saves that choice and does not start them. The page allows only one approved design at a time, so a second approval is refused until the first is cleared.

## Why the other approvals did not start generation

Harsha approved Fuller natural brows at 11:02:50 UTC. That image is a QC fail. A failed design cannot start the reference sheet, so no front, three-quarter, back, or profile image was requested.

Later attempts to approve Part off his own right were refused because Fuller natural brows was already the approved concept. Those refusals are in the review audit. They did not call Nano Banana.

| Time (UTC) | Design | Decision | Result |
| --- | --- | --- | --- |
| 11:02:50 | Fuller natural brows | approve, harsha, studio | Applied. QC fail, so the next stage did not start. |
| 11:11:47 | Fuller natural brows | approve again | Refused. Already approved. |
| 11:12:07 through 11:15:14 | Part off his own right | approve, eight attempts | Refused. Another concept was already approved. |
| After that | Fuller natural brows | selection cleared | Approval returned to pending. The 11:02:50 approval stays in the audit. |

There are no rejection records.

## Generated images

Run `aarav-real-2026-12-15`. Provider: Gemini Developer API, model `gemini-nano-banana-3`, 1K, 864×1152 PNG. Three successful calls. No repairs. Calls are stored on the shared generation ledger in `outputs/FIRST_LIGHT_DEMO/provider_calls.json` with `projectId` `AARAV_DEMO`. No separate Aarav ledger was created.

| Design | Asset | Call | SHA-256 | Input tokens | Thinking tokens | Image tokens | Usage-calculated |
| --- | --- | ---: | --- | ---: | ---: | ---: | ---: |
| Part off his own right | `ast_b7ade2f3-1067-4cbe-90f0-2dec34b4c48a` | `e3f8fdc3-0e5e-41c9-9c6e-da53c8ad7bb2` | `7c6076935b49f61d21fc0cfb28aa71f191ecef7087d656d220ddbfc5d8c61911` | 303 | 774 | 1120 | $0.03985950 |
| Fuller natural brows | `ast_730a131a-3ee4-4150-82ee-7b3438d830d2` | `2cb28613-2039-4a94-b993-745bbd8d1a90` | `c73ec1f60b13284578bf4ec0747033ea7ce419b1f416c3df45e56601cc02f0ad` | 303 | 804 | 1120 | $0.04008450 |
| Centred part | `ast_62862ece-b515-4200-a8ff-0c890a7c9184` | `8a9e0e0f-ca20-4a6d-8a78-8af04b8f695c` | `2e3ad31f5c36c39c1d38cc1c6b41655d6526201bc61a811b5661261ca04f24e3` | 296 | 654 | 1120 | $0.03894900 |

Image generation total, usage-calculated: **$0.11889300**. Each call returned HTTP 200. No provider request id was returned. The image portion of each call is $0.03360000. The rest is input text and thinking at the standard rates.

## QC checklist

Reviewer `qc-reviewer`, model `gemini-3.5-flash`, separate from Nano Banana. The generation prompt was not in the review packet. Every item below was required. The only failed item on either failed image is `mark_side`: the brief's small scar on Aarav's own-right eyebrow, which is screen-left when he faces the camera.

Aarav QC spend: $0.01259850, $0.01138050, and $0.01038750. Combined **$0.03436650**. This is not on the image ledger and is not invoice-confirmed.

### Part off his own right — pass

| Checklist item | Result | Evidence |
| --- | --- | --- |
| image_readable | pass | Decoded 864×1152 PNG. |
| aspect_ratio | pass | 864×1152 against 3:4. |
| not_blank | pass | Luminance standard deviation 70.15. |
| no_unwanted_text | pass | No margin text band. |
| no_watermark | pass | Corners match the background. |
| age_appearance | pass | Late-20s appearance. |
| body_proportions | pass | Head and shoulders look proportionate. |
| skin_tone | pass | Medium warm brown skin. |
| eye_colour | pass | Deep-brown eyes and dark natural eyebrows. |
| hair_style | pass | Short black textured hair. |
| mark_side | pass | A small scar is visible on the eyebrow on screen-left, his own right. |

### Fuller natural brows — fail

| Checklist item | Result | Evidence |
| --- | --- | --- |
| image_readable | pass | Decoded 864×1152 PNG. |
| aspect_ratio | pass | 864×1152 against 3:4. |
| not_blank | pass | Luminance standard deviation 75.14. |
| no_unwanted_text | pass | No margin text band. |
| no_watermark | pass | Corners match the background. |
| age_appearance | pass | Late-20s appearance. |
| body_proportions | pass | Lean athletic proportions. |
| skin_tone | pass | Medium warm brown skin. |
| eye_colour | pass | Deep-brown eyes and thick eyebrows. |
| hair_style | pass | Short textured black hair. |
| mark_side | **fail** | No scar visible on the own-right eyebrow (screen-left). |

### Centred part — fail

| Checklist item | Result | Evidence |
| --- | --- | --- |
| image_readable | pass | Decoded 864×1152 PNG. |
| aspect_ratio | pass | 864×1152 against 3:4. |
| not_blank | pass | Luminance standard deviation 71.63. |
| no_unwanted_text | pass | No margin text band. |
| no_watermark | pass | Corners match the background. |
| age_appearance | pass | Late-20s appearance. |
| body_proportions | pass | Lean head-and-shoulders build. |
| skin_tone | pass | Medium warm brown skin. |
| eye_colour | pass | Deep-brown eyes and thick natural eyebrows. |
| hair_style | pass | Short textured black hair. |
| mark_side | **fail** | No scar visible on the screen-left (own-right) eyebrow. |

## Stages not started

| Stage | State |
| --- | --- |
| Reference views: front, three-quarter, back, profile | Not generated. |
| Expressions: neutral, happy, sad, angry, surprised | Not generated. |
| Costume | Not generated. |
| G1 lock | Not recorded. |
| Rejections | None. |

The shared generation ledger still has the 11 earlier rows in place. After these three Aarav calls the stored capacity shown on the review page was 14 successful calls, 10 remaining slots, and $4.47286700 remaining. Reserved was $0.52713300. Those figures include the historical estimated rows. They are not an invoice.
