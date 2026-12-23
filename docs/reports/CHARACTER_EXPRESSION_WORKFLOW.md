# Character and expression workflow

The mocked path from design selection through expression pause and costume start already runs in the workflow tests. This change adds the unsent repair jobs for the two failed Mira expressions. No image was generated.

## What is already enforced

`advancePipeline` does not approve assets. It waits for a human design selection, generates the four reference views from that design only, waits until every view is approved, then generates the three script expressions. `needs_person` or any non-pass QC leaves the expression stage unresolved, so costume does not start. A lost provider response is not requested again. `productionEligibility` stays separate from approval.

Focused tests: `tests/integration/pipeline-advance.test.ts`, 5 passed, plus the new repair test.

## Repair ladder

`controlledRepairStep` is the server gate. For these two failures the next step is `repeat_same_request`, and `callProvider` is false because execution is not authorized. Targeted edit is unavailable: Nano Banana 3 only generates a full image. Another model is disabled: only Nano Banana 3 is authorized.

The two jobs are in `outputs/FIRST_LIGHT_DEMO/expression-repair-plan.json`. Looking down is omitted because its QC is `pass`.

| Expression | Asset | QC | Next step | Estimate | Reserve |
| --- | --- | --- | --- | --- | --- |
| Neutral | `ast_d7b28f9a-bf52-4640-aa68-653f84e66ba5` | `fail` | repeat once, not sent | $0.04032000 | $0.04838400 |
| Just noticed | `ast_23396880-3563-41c2-b7e6-8b4808f88eee` | `fail` | repeat once, not sent | $0.04032000 | $0.04838400 |

Each estimate is one 1K Nano Banana 3 image plus four reference inputs. Two repairs reserve about $0.096768. That is image-generation spend and is not covered by the Gemini QC pilot. The original assets, QC files, and approvals were not replaced.

## Still required from a person

Approve or reject each expression after QC. Neutral and just noticed are QC failures, so approval alone does not make the expression stage complete. Looking down passed QC and is still pending approval. Costume stays blocked.

## Tests

`npx tsc --noEmit` passed. Pipeline tests 5/5 and `tests/unit/expression-repair.test.ts` passed. These are mocked or local. They are not new generated images.

## Preflight for the authorized repair — stopped, nothing sent

Checked on 15 December 2026 before any generation call. No Nano Banana request was submitted. No new asset was saved. The three original expression files, their QC reports, and their pending approvals were not modified. The provider ledger file is still the 14 December file, 28114 bytes, last modified `2026-12-14T10:35:33.960Z`.

| Check | Result |
| --- | --- |
| Git branch and working tree | This directory is not a git repository, so there is no branch to report. |
| Prepared jobs | Both jobs are still `submitted: false`. Next step is `repeat_same_request`. Looking down has no job. |
| Same request already on the ledger | Neutral prompt hash `d34d78a146ff…` is expression attempt 11. Just noticed `5eb967e47b95…` is attempt 21. Both succeeded. There is no `expression_repair` call. |
| Original files | All three image hashes match `metadata.json`. Neutral and just noticed are QC `fail`. Looking down is QC `pass`. All three approvals are `pending`. |
| QC parser | `tests/unit/gemini-reviewer.test.ts`, 5 passed. Invalid confidence and incomplete JSON are rejected, not turned into a pass. A new review would be bound to the new image hash through `packetFingerprint` and `qcStillApplies`. |
| QC reviewer budget | Pilot spend recorded at $0.1288875 of the $2 cap. About $1.87 remains. That budget does not pay for image generation. |
| Generation ledger | 10 succeeded calls of `maxCalls` 11. About $4.63208 of the $5 generation budget remains. One paid call slot is left. |
| Two repair reservations | Each 1K call with four references reserves $0.048384. Two reserve $0.096768, which matches the authorized aggregate. |

The dollar reservation fits. The call cap does not. A second repair would be refused with the paid-call cap after the first success, and the ledger policy was not changed. Because both authorized repairs cannot be reserved, neither request was sent.

Neutral and just noticed remain the original failed assets. Looking down was not regenerated. Human approval is still pending on all three. Costume is not eligible: two required expressions are QC `fail`, and none of the three has human approval.

No new provider call, asset id, QC packet, or generation spend exists for this repair. The expression stage is not complete.

## Neutral same-request repair — real image, QC fail

On 15 December 2026 the single remaining generation slot was used for Neutral only. Just noticed was not submitted. Looking down was not regenerated. The ledger `maxCalls` stayed 11.

| Item | Value |
| --- | --- |
| Provider call | `4c18b6e4-0dc4-4b11-90ba-811f6d062ef9`, succeeded, attempt 12, step `expression_repair` |
| Model | `gemini-nano-banana-3` |
| Request | The original Neutral prompt, hash `d34d78a146ffead9e2661dbf3f3e1797c07e113b6ad9e2ab6bd478b813bc5a6d`, plus the same four approved views |
| New asset | `ast_bcac6ea9-3e19-4057-9164-0a511894587a` |
| New sha256 | `e0bbd9a0db6c33e30890b8d5048f12b67c6a57cac18bc9dab233a86146b5d571` |
| Parent | `ast_d7b28f9a-bf52-4640-aa68-653f84e66ba5` |
| Technical QA | Readable, 864×1152, 3:4, not blank, no measured text or watermark. Colour compliance unavailable. |
| QC packet | `5267bd5bef6e3bcf628f3c88d0c113b9d938b970a17bf959f36b3071720c5ad6` |
| QC verdict | `fail`. Gaze is at the camera, not down at a phone. The expression is a front portrait rather than the phone scene. Identity, age, hair, and the screen-right / own-left mole passed. |
| Approval | `pending`. QC did not approve it. |
| Generation cost | Estimated $0.04032000. The quote reservation was $0.04838400. The settled ledger entry is estimated, not an invoice. |
| QC cost | $0.0173055 at the gemini-3.5-flash rates. Usage 8549 prompt tokens and 498 candidate tokens. |

The original three images and their QC files were still intact after the save. The same request was not sent again after the QC fail. There is no generation slot left, so a prompt revision is not reserved.

## Budget

| Budget | Before | After |
| --- | --- | --- |
| Generation calls | 10 of 11 | 11 of 11 |
| Generation remaining | about $4.63208000 | $4.59176000 |
| QC pilot | $0.1288875 of $2 | $0.1461930 of $2 |

## Stage

Costume is not eligible. The newest Neutral is QC `fail` and unapproved. Just noticed is still the original QC `fail` and unapproved. Looking down is QC `pass` and unapproved. The expression stage is not complete.

The review page at http://127.0.0.1:4173/ shows the original Neutral and the repaired Neutral as separate cards. The repaired image returns HTTP 200. Approval is still pending.

## Tests after the gate change

Costume now waits for a current QC pass and a human approval on every required expression. Focused tests passed: pipeline advance, deliverables, Anaya mock, repair reservation, Gemini reviewer, and review decisions. Anaya is mock only and is recorded in `docs/reports/NEW_CHARACTER_WORKFLOW_DEMO.md`.
