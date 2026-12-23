# Independent QC execution

Three new visual reviews were persisted. Two failed and one passed. None are human-approved. Costume was not started.

## Root cause

The saved body `tests/fixtures/gemini-neutral-response.json` is complete (`finishReason: STOP`). It is a one-element array around `{ checks: [...] }`, not a top-level checks object. All 17 returned items have evidence longer than 8 characters. Every `confidence` is the integer `3`. Nothing in that body documents a 1–5 scale, so `3` is not converted. The server still requires 0 to 1.

The request now sends Gemini `responseSchema` for one object with `checks`, answers limited to `pass`, `fail`, and `not_visible`, and a numeric confidence. The prompt states that confidence is 0.0 to 1.0 and not a 1 to 5 score. The server validator was not changed. A value outside 0 to 1 is still rejected.

The provider returned `modelVersion: gemini-3.6-flash` for every call. The request asked for `gemini-3.5-flash`. Cost below uses the higher published `gemini-3.5-flash` standard rates, $1.50 input and $9.00 output per million tokens.

## Reviews

| Expression | Asset | Packet | API | Normalized | Persisted QC | Approval |
| --- | --- | --- | --- | --- | --- | --- |
| Neutral | `ast_d7b28f9a-bf52-4640-aa68-653f84e66ba5` | `2a9b74b4c477f2a06a6088f6719211126d68eb422b2761ab8d5250f85030052e` | HTTP success, STOP | Valid | `fail` | pending |
| Just noticed | `ast_23396880-3563-41c2-b7e6-8b4808f88eee` | `f594e93f85200d101a13a8727a32508567fb1611b35f1b88a27ad2afeb661c90` | HTTP success, STOP | Valid | `fail` | pending |
| Looking down | `ast_a0c87005-b086-4b34-a4ed-a724eee98587` | `cae4be9c278d7297bf6bd7e81164cf69ab5fae79a69a062bf9d4a67e887e1e97` | HTTP success, STOP | Valid | `pass` | pending |

Usage, standard tier, 7,480 image tokens on each call:

| Expression | Prompt tokens | Candidate tokens | Calculated cost |
| --- | --- | --- | --- |
| Neutral | 8553 | 803 | $0.0200565 |
| Just noticed | 8548 | 816 | $0.020166 |
| Looking down | 8546 | 809 | $0.0201 |

Neutral fails because gaze does not match the shot eyeline: "Subject looks forward at camera, not down at a phone." Identity, age, hair, and the screen-right / own-left mole passed. Just noticed fails expression and gaze: the reviewer did not see her noticing a cracked phone, and the gaze is forward. Looking down passes, including downward gaze and the same mole side. That pass is not a human approval.

Raw bodies are in `outputs/FIRST_LIGHT_DEMO/qc-vision-raw/`. The earlier confidence-3 body is preserved at `tests/fixtures/gemini-neutral-response.json`.

## Spend

| Item | Amount | Kind |
| --- | --- | --- |
| First failed request | $0.04848 | Reserved ceiling. Actual bill unknown. |
| Confidence-3 neutral call | $0.020085 | Calculated from returned usage. |
| Three persisted reviews | $0.0603225 | Calculated from returned usage. |
| Held total | $0.1288875 | |
| Cap remaining | $1.8711125 | |

The generation ledger was not modified.

## Tests

`npx tsc --noEmit` passed. Five focused reviewer tests passed, including the saved confidence-3 fixture, a 0–1 acceptance, duplicates, an invalid answer, thought text, and truncated JSON. Those tests are not a substitute for the three persisted reviews.

## Page and workflow

http://127.0.0.1:4173/ shows the three packet ids, the screen-right mole evidence, and pending approval. The looking-down image returns HTTP 200.

Costume is blocked. Neutral and just noticed are QC `fail`, and all three approvals are still pending. A QC pass does not approve an asset. Props, locations, scene keys, storyboards, and keyframes were not generated.

Repair jobs for the two failures are prepared and not submitted. See `docs/reports/CHARACTER_EXPRESSION_WORKFLOW.md`. Looking down is not repaired.
