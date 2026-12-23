# Anaya workflow demonstration

Anaya is a separate example character. Every image in this demonstration was produced by the mock provider. **MOCK / NOT A REAL GENERATED IMAGE.** This does not validate her face, the right-cheek beauty mark, or image quality.

## Identity

Anaya is 26, an Indian woman, with warm medium-brown skin, an oval face, dark-brown almond-shaped eyes, thick eyebrows, and shoulder-length wavy black hair with a side part. Her identifying mark is a small beauty mark on her own right cheek. Day 1 costume is a muted teal kurta. The fixture is `fixtures/anaya-demo/project.json`. It does not use Mira's asset ids, face, or own-left mole.

The script requires three expressions: neutral, just noticed, and looking down.

## What the mock exercised

The test `tests/integration/anaya-workflow.test.ts` uses the existing design, reference-sheet, expression, review, and costume functions.

| Step | Result |
| --- | --- |
| Three design options | Saved. None was auto-selected. |
| Human design selection | Required before reference views. |
| Four reference views | Generated from the selected design only. |
| Human view approval | Required before expressions. |
| Expressions | Three separate assets. A required `not_visible` answer did not become a pass. |
| Human expression approval | Required before costume. |
| Costume | Started only after QC pass and approval, from the four approved views. Costume approval stayed pending. |
| Stale hash | `qcStillApplies` rejected a mismatched hash, and a stale neutral expression stayed unresolved. |

The mock review HTML for `ANAYA_DEMO` includes the line `MOCK / NOT A REAL GENERATED IMAGE`. The live page at http://127.0.0.1:4173/ is the Mira project, not this mock.

## Paid plan, not executed

The generation ledger now has 11 succeeded calls of a maximum of 11. Anaya was not submitted.

| Step | Calls | References | Reserve each | Reserve total |
| --- | --- | --- | --- | --- |
| Design options | 3 | 0 | $0.04032000 | $0.12096000 |
| Reference views | 4 | 1 | $0.04233600 | $0.16934400 |
| Expressions | 3 | 4 | $0.04838400 | $0.14515200 |
| Day 1 costume | 1 | 4 | $0.04838400 | $0.04838400 |
| Total | 11 | | | $0.48384000 |

Independent QC would be additional Gemini text reviews, separate from this generation reserve. Those reviews were not sent. The ledger was not modified to make room for Anaya.

## Next step

Anaya needs 11 new Nano Banana 3 call slots and a $0.48384000 generation reservation, plus a separate QC authorization, before any real image is requested.
