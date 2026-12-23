# Budget and cost tracking status

Reporting date: 15 December 2026. Provider: Nano Banana 3 (`gemini-nano-banana-3`). No paid call was sent for this report. `outputs/FIRST_LIGHT_DEMO/provider_calls.json` was read and not modified. `maxCalls` is still 11.

## Film figure and local ledger

Module 2's $150 film figure, the $47 Second Cup test, and the $103 arithmetic remainder are not stored in this repository and are not the image-generation budget. The only enforced generation budget is the local ledger.

| Metric | Value |
| --- | --- |
| Local test budget | $5.00000000 |
| Calls stored | 11 |
| `maxCalls` | 11 |
| Call state | 11 `succeeded` |
| Cost status | 11 `estimated` |
| Estimated total | $0.40824000 |
| Reserved total | $0.40824000 |
| Usage-calculated | $0.00000000 |
| Invoice-confirmed | $0.00000000 |
| Dollar headroom | $4.59176000 |
| Remaining call slots | 0 |

Dollar headroom does not add a call slot. The ledger was not reset.

The Meera mock run `meera-gating-2026-12-15` added no ledger row. That run has a Studio-selected design, four Studio-approved reference views, a Studio G1 lock, five Studio-approved expressions, and no costume. Every Meera image is a mock.

## Aarav quote, not authorized

A successful Aarav still set, with no repairs, is 13 Nano Banana 3 calls at 1K. The costume generator stores one image for one story day and sends the four approved sheet views as references. It does not request extra costume detail views. Quotes come from `quoteImageCall` and `data/pricing/gemini-image.json` (`gemini-nano-banana-3-standard-2026-12-14`). The reserve is 1.2 times the estimate.

| Call | Count | References | Estimated each | Reserve each | Estimated total | Reserve total |
| --- | --- | --- | --- | --- | --- | --- |
| Design options | 3 | 0 | $0.03360000 | $0.04032000 | $0.10080000 | $0.12096000 |
| Sheet views | 4 | selected design | $0.03528000 | $0.04233600 | $0.14112000 | $0.16934400 |
| Expressions | 5 | four sheet views | $0.04032000 | $0.04838400 | $0.20160000 | $0.24192000 |
| Costume | 1 | four sheet views | $0.04032000 | $0.04838400 | $0.04032000 | $0.04838400 |
| Total | 13 |  |  |  | $0.48384000 | $0.58060800 |

Each paid call still waits for the human approval the workflow requires. A design call needs no prior image. Sheet views need a Studio-selected, QC-passed design. Expressions and the costume need G1: four QC-passed views approved in the review page. A repair is extra and is not in this table. The supported ladder can add at most two generation calls for one failed asset before `needs_person`.

Independent QC is not a Nano Banana call and is not charged to this ledger. The ceiling uses `quoteVisionReview` for `gemini-3.5-flash`: $1.50 per 1M input tokens, $9.00 per 1M output tokens, 1,120 tokens per image, 3,000 text tokens, and 2,560 assumed output tokens.

| Packet | Images | Ceiling each | Count | Ceiling total |
| --- | --- | --- | --- | --- |
| Design | 1 | $0.029220 | 3 | $0.087660 |
| View | 2 | $0.030900 | 4 | $0.123600 |
| Expression | 5 | $0.035940 | 5 | $0.179700 |
| Costume | 5 | $0.035940 | 1 | $0.035940 |
| Total |  |  | 13 | $0.426900 |

Generation estimate plus QC ceiling is $0.910740. The generation ledger must be able to reserve $0.58060800 before the first image call. It cannot reserve that call: the first design reserve is $0.04032000, and the call cap is already 11 of 11.

## Decision

Real Aarav generation needs a project-owner budget confirmation and a ledger capacity change made under the existing reservation rules. The local ledger must not be reset or bypassed. No Aarav image was requested.
