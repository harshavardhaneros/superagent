# Aarav QC correction — final report (15 December 2026)

## Root cause

**Primary:** Two of three real Nano Banana 3 design images did not show a certifiable scar on Aarav’s **anatomical own-right eyebrow** (screen-left when he faces the camera). Independent vision QC correctly failed only `mark_side`; all technical and other identity checks passed on those assets.

**Contributing:** Stored per-asset `prompt.txt` files (frozen at generation time) contain **Mira-style wording** — feminine pronouns (`her own right`), design lines about hair tucked behind the ear, and weaker scar placement language — so the model was not consistently instructed to render a visible own-right eyebrow scar on a **male** character with **short** hair.

**Not the cause:** QC mis-ranking “bad portraits.” One design passed the same checklist with the same reviewer and rules. `sawGenerationPrompt: false` on historical runs is correct; failures were visual, not prompt-leakage.

## Prompt issues found (historical `prompt.txt`, unchanged)

| Asset | Label | Issues in frozen prompt |
| --- | --- | --- |
| `ast_b7ade2f3-…` | Part off his own right | `her own right` (eyebrow + part line); scar line present but subtle |
| `ast_730a131a-…` | Fuller natural brows | `her own right`; hair **tucked behind her own right ear** (contradicts short hair) |
| `ast_62862ece-…` | Centred part | `her own right`; scar wording only, no strengthened placement |

**Corrected recipes (future runs only):** `src/prompts/recipes.ts` — male guard, short-hair guard, explicit scar on anatomical own-right eyebrow / screen-left, no mirror to own-left. Separate copies: `fixtures/aarav-demo/corrected-prompts/*.txt` and `outputs/AARAV_DEMO/assets/*/prompt-revision-corrected.txt`. Original `prompt.txt` and images were **not** edited.

## QC packet improvements

| Area | Change |
| --- | --- |
| Images | Full frame + labelled eyebrow crops SCREEN-LEFT / SCREEN-RIGHT (`src/qc/face-crops.ts`) |
| Context | Character card summary in packet (`src/look/character-card.ts`); used from `scripts/aarav-design-qc.ts` for future QC only |
| Reviewer | Eyebrow/scar instructions; `mark_side` evidence validated (`src/qc/mark-evidence.ts`, `src/qc/gemini-reviewer.ts`) |
| Prompt isolation | Reviewer instruction text avoids false “generation prompt” trip in `assertPromptAbsent` |
| Studio UI | Per-item QC table, overall verdict, technical vs independent QC, human approval separate (`src/review/decisions.ts`, `src/review/page.ts`) |

## Reference ZIP comparison

See [AARAV_QC_REFERENCE_IMPLEMENTATION_COMPARISON.md](./AARAV_QC_REFERENCE_IMPLEMENTATION_COMPARISON.md). v2multi’s `qc-verdict.ts` own/screen evidence rules informed `mark-evidence.ts`; film/scene QC was not ported.

## QC rule changes

| Rule | Changed? |
| --- | --- |
| `mark_side.mustPass` | **No** — remains `true` |
| `not_visible` on must-pass | **No** — still overall fail / blocked |
| Fail → pass rewriting | **No** |
| Studio approval overriding QC fail | **No** — `src/workflows/gates.ts` still requires `qcStatus === "pass"` for downstream stages |
| Historical `qc.json` | **No edits** |

Mandatory identity protection for the own-right eyebrow scar remains intact.

## Candidate ranking correction

`outputs/AARAV_DEMO/candidate-comparison.json` previously could show stale `qcStatus` from an early compare pass. `src/look/candidate-comparison.ts` `refreshCandidateComparison()` rebuilds rows from each asset’s authoritative `qc.json` / store state. Wired on Aarav review packet build (`src/review/decisions.ts`) and used after ranking fix.

**Current authoritative state:**

- `recommendedAssetId`: `ast_b7ade2f3-1067-4cbe-90f0-2dec34b4c48a` (QC **pass**)
- Two fail assets: `qcStatus` **fail** on `mark_side` only

Historical prompt text remains embedded in comparison rows (from stored `prompt.txt`) for audit; QC statuses reflect final vision QC.

## Tests

`npm test`: **157 tests, 0 failures.**

Added/updated coverage in `tests/unit/aarav-qc-correction.test.ts` (and related suites) for:

1. Correct-side visible scar evidence acceptable  
2. Missing / wrong-side scar fail evidence rules  
3. Uncertain orientation → `not_visible` evidence rules  
4. Screen + own-side in evidence  
5. Generation prompt absent from reviewer packet  
6. One must-pass fail → overall fail (`verdictFrom`)  
7. Gates / approval cannot bypass QC fail  
8. Stale all-fail ranking vs authoritative pass row  
9. Mira/Meera prompt tests unchanged in behaviour  

## Paid generation and historical records

| Item | Status |
| --- | --- |
| Regenerate two QC-fail designs | **Not done** (not authorized) |
| New provider / ledger calls for correction | **None** |
| Historical images, asset IDs, hashes | **Unchanged** |
| Historical `qc.json`, approvals, audit log | **Unchanged** (except prior deliberate clearing of erroneous approval on a fail asset, documented in debug report) |
| Mira / Anaya / Meera outputs | **Unchanged** |

## Demonstration path

Use QC-pass design **Part off his own right** (`ast_b7ade2f3-…`) if a human selects it in Studio. Reference-view generation was **not** started automatically.

## Files touched (summary)

- QC / review: `mark-evidence.ts`, `face-crops.ts`, `gemini-reviewer.ts`, `character-card.ts`, `candidate-comparison.ts`, `compare.ts`, `decisions.ts`, `page.ts`, `server.ts`, `recipes.ts`, `run.ts`, `aarav-design-qc.ts`
- Tests: `aarav-qc-correction.test.ts`, `prompt-and-schema.test.ts`, review integration banner/route restore
- Docs: this report, reference comparison, prior debug report unchanged

**Stop condition met:** correction implemented, tests green, documentation complete, no paid generation.