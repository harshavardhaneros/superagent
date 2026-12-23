# Meera workflow gating correction

The historical mock run in `outputs/MEERA_DEMO` was left unchanged, including its 14 images, asset IDs, hashes, QC files, repair attempts, and the scripted review decision. That run is evidence of a gating defect. It is not the corrected workflow.

No paid Nano Banana call was made. The FIRST_LIGHT_DEMO ledger is still 11 succeeded calls of `maxCalls` 11. No GPU was used. Mira and Anaya stored records were not modified.

## Root cause

`advancePipeline` treated any `approval.state === "approved"` design as selected. `runExpressions` then required only that the four views were approved. It did not require QC `pass`, a Studio decision, or G1. `recordReviewDecision` was called from the demonstration script, so a scripted approval was enough to generate expressions while every design and view was QC `fail` with workflow state `needs_person`.

## Server-side gates

These checks are in `src/workflows/gates.ts` and are used by the sheet, expression, costume, and element-source functions.

- A direct `recordReviewDecision`, `chooseImage`, or `selectDesignAndAdvance` call stores `channel: "script"`. That does not select a design.
- The review-page `POST /api/decisions` handler is what stores `channel: "studio"`.
- The reference sheet starts only for a Studio-selected design whose independent QC verdict is `pass`, whose workflow state is not `needs_person`, and whose required answers are not `fail` or `not_visible`. Technical answers must be stored.
- G1 is written only by that same Studio request, and only after all four views are QC `pass` and Studio-approved. `recordReferenceLibrary` from a script throws.
- Element-source records are written only when that G1 record matches the current views. They are not written with `g1Locked: false`.
- Expression generation returns blocked, with no provider call, until G1 is recorded.
- Costume generation uses the same library check, so a failed sheet cannot start it.
- An expression set is complete only when every required expression's newest current asset is QC `pass`.

A QC pass does not write an approval. A Studio approval does not change a QC `fail` into a `pass`.

## Character prompts

Design-option text is built from the current character's `hair` field. Meera's options say `long black hair tied into a low braid` and do not say `shoulder-length`. Mira's historical prompt files were not rewritten. Her card still supplies her own hair when a new prompt is built.

## Tests

`npx tsc --noEmit` completed with no errors.

`npm test` reported 139 tests, 139 passed, 0 failed.

`tests/integration/workflow-gates.test.ts` drives the review server for the Studio cases and calls the workflow functions directly for the scripted cases. It covers a missing selection, a scripted approval, a Studio approval of a QC failure, a `not_visible` required view, QC pass without library approval, G1 locked through the review page, expression generation after that G1, and an incomplete set when a required view fails. The hairstyle assertion is in `tests/unit/prompt-and-schema.test.ts`.

## Fresh run

Run ID: `meera-gating-2026-12-15`

Project: `MEERA_GATING`

Page: `http://127.0.0.1:4173/meera-gating`

Three mock designs were saved. No person selected one. Downstream work was not started.

| Asset | QC | Approval | SHA-256 |
| --- | --- | --- | --- |
| `ast_5ebf21db-142b-4283-aa4d-b49a222702b5` | pass | pending | `2dc531c8696e5aa49c19e09b71f8c9dc7bf406ebfd268fc2cb3311109a68c7a8` |
| `ast_c938ab7c-b7ce-40b7-829c-bd1aba760546` | pass | pending | `f6f6673af444d7321276f37adba2c0bf28431a29986a92ee5eb08abf9de4a5a3` |
| `ast_07358073-a86a-4777-82c5-cf9560bfa176` | pass | pending | `b06a0e6b4b8b4eebf78f22e0d12ae07440a33397a4b554c89462cb7f82099acf` |

The QC `pass` values come from the mock reviewer, not from a real face. Each image is labelled `MOCK — NOT A REAL GENERATED IMAGE`.

Human interaction: none. The workflow is pending at design selection.

G1: not recorded.

Expression generation: not eligible. No expressions were created.

Element sources: not created.

Path B was not run. It needs a person to select a design in the review page and, after the views pass QC, to approve the reference library there. This run does not invent that approval.
