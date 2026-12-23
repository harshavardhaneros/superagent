# Aarav real generation cost and budget report

Reporting date: 15 December 2026. Stage 1 is complete and stopped for a human selection. These images are real Nano Banana 3 outputs, not mocks.

## Approval scope

The project owner approved the Aarav demonstration. This run treats that as authorization for the 13 base generation calls and the $0.58060800 generation reserve, plus the separate QC ceiling of $0.426900. Repair calls are not authorized. None were sent.

## Ledger

The existing file `outputs/FIRST_LIGHT_DEMO/provider_calls.json` was not reset. Only `budget.maxCalls` changed, from 11 to 24. That is the 11 historical calls plus the 13 approved base calls. The dollar budget stayed $5.00000000.

All 11 historical rows are still present, still `succeeded`, and still `estimated`. Their IDs were not changed.

| | Before | After Stage 1 |
| --- | ---: | ---: |
| `maxCalls` | 11 | 24 |
| Succeeded generation calls | 11 | 14 |
| Remaining call slots | 0 | 10 |
| Usage-calculated generation cost | $0.00000000 | $0.11889300 |
| Invoice-confirmed | $0.00000000 | $0.00000000 |
| Remaining dollars | $4.59176000 | $4.47286700 |

The three new rows are project `AARAV_DEMO`. An over-budget reservation is still rejected. No call was sent without a reservation.

## Stage 1 designs

Run `aarav-real-2026-12-15`. Provider: Gemini Developer API, `generativelanguage.googleapis.com/v1beta/interactions`, model `gemini-nano-banana-3`, 1K. Three real calls. No reference views, expressions, or costume.

The Interactions response did not include `promptTokenCount`. It included `total_input_tokens`, `input_tokens_by_modality`, `total_output_tokens`, `output_tokens_by_modality`, and `total_thought_tokens`. Those stored fields were priced at the standard rates: input $1.50, thinking $7.50, image output $30 per million tokens. The response did not include a provider request id or an invoice amount. Usage-calculated is not an invoice charge.

The stored option ids stay the same. The display names follow Aarav's short hair. They are not Mira's "off-centre part", "hair tucked", or "fuller ends" labels.

| Image | Asset | SHA-256 | Input | Thinking | Image tokens | Estimated | Usage-calculated | Billing |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Part off his own right | `ast_b7ade2f3-1067-4cbe-90f0-2dec34b4c48a` | `7c6076935b49f61d21fc0cfb28aa71f191ecef7087d656d220ddbfc5d8c61911` | 303 | 774 | 1120 | $0.03360000 | $0.03985950 | usage_calculated |
| Fuller natural brows | `ast_730a131a-3ee4-4150-82ee-7b3438d830d2` | `c73ec1f60b13284578bf4ec0747033ea7ce419b1f416c3df45e56601cc02f0ad` | 303 | 804 | 1120 | $0.03360000 | $0.04008450 | usage_calculated |
| Centred part | `ast_62862ece-b515-4200-a8ff-0c890a7c9184` | `2e3ad31f5c36c39c1d38cc1c6b41655d6526201bc61a811b5661261ca04f24e3` | 296 | 654 | 1120 | $0.03360000 | $0.03894900 | usage_calculated |

Each image is 864 by 1152. HTTP status 200. No lost response. No repair call.

## QC

Independent reviewer: `qc-reviewer` on `gemini-3.5-flash`, Gemini Developer API `generateContent`, text output only. It can read the image. The packet contains the image and the checklist. The generation prompt is refused if it appears in that packet. QC is not on the image ledger. It uses the existing $2 vision cap. Prior recorded vision spend was $0.12888750. These three reviews added $0.03436650. Combined recorded vision spend is $0.16325400. None of it is invoice-confirmed.

| Asset | Verdict | Workflow | Approval | Failed required item |
| --- | --- | --- | --- | --- |
| `ast_b7ade2f3-1067-4cbe-90f0-2dec34b4c48a` | pass | clear | pending | none |
| `ast_730a131a-3ee4-4150-82ee-7b3438d830d2` | fail | clear | pending | `mark_side`: no scar on the own-right eyebrow |
| `ast_62862ece-b515-4200-a8ff-0c890a7c9184` | fail | clear | pending | `mark_side`: no scar on the own-right eyebrow |

The informational recommendation points at `ast_730a131a-3ee4-4150-82ee-7b3438d830d2`. That image failed QC. It is not selected.

## Stop

No person has selected a design. Reference views were not generated. The page is [http://127.0.0.1:4173/aarav](http://127.0.0.1:4173/aarav).

`npx tsc --noEmit` completed with no errors. `npm test` reported 142 tests, 142 passed, 0 failed.
