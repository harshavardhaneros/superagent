# Aarav reference-view QC debug report — 15 December 2026

## Executive summary

The four reference-view images are **real generations** tied to the **QC-pass, Studio-approved** design `ast_b7ade2f3-1067-4cbe-90f0-2dec34b4c48a` (Part off his own right). **Independent vision QC never ran** on save: `persist()` completed technical QA only and filled semantic slots with the disconnected-reviewer placeholder. Stored `qc.json` verdict **`fail`** and **`workflowState: needs_person`** reflect **missing observation**, not a reviewer-judged identity or scar failure. Studio should show **QC PENDING** for display (see code changes); historical files are unchanged.

**No gate bypass:** approval audit shows erroneous early approve on a QC-fail design, cleared, then valid approve on the pass design at `2026-12-15T11:23:33Z`; reference assets created `11:23:45`–`11:24:31Z`. **G1 not recorded** (`g1.json` absent).

Front asset id note: stored id is `ast_cfa448a7-5ebc-43b8-929e-6187ca3cf4ae` (not `ast_cf448a7-…`).

---

## Per-view findings

| View | Asset | Generation | Parent design | Vision QC | UI vs authoritative |
| --- | --- | --- | --- | --- | --- |
| Front | `ast_cfa448a7-…` | Yes (`5aafad07-…`) | `ast_b7ade2f3-…` | **Not run** (placeholder `not_visible`) | Display **pending**; stored **fail** / needs_person |
| Three-quarter | `ast_a81bb496-…` | Yes | Same parent | **Not run** | Same |
| Back | `ast_ff249c94-…` | Yes | Same parent | **Not run** | Same |
| Profile | `ast_5ee95253-…` | Yes | Same parent | **Not run** | Same |

### Common `qc.json` pattern (all four)

- **Technical** (`image_readable` … `no_watermark`): **pass**, `source: deterministic`.
- **Visual** identity rows: **not_visible**, evidence *"No image-understanding reviewer is connected…"*, `confidence: 0`.
- `reviewer`: `qc-reviewer`, `sawGenerationPrompt`: false.
- `qc-evaluations/*.json`: `semanticAvailable: false`, `semanticallySelectable: false`.

No Gemini `qc-reviews` checklist answers for these assets beyond packet metadata; no separate identity-observation record.

---

## Investigation answers (section 2)

| Question | Answer |
| --- | --- |
| Generated after design selection? | **Yes** — timestamps after Studio approve on pass design. |
| Correct parent? | **Yes** — `parentAssetId` and `referenceAssetIds` = `ast_b7ade2f3-…`. |
| Correct Aarav card? | **Yes** — entity `AARAV`, `promptVersion` 1.2.0, fixture `fixtures/aarav-demo/project.json`. |
| Mira template on generation? | **No** for stored `prompt.txt` on views — uses **his** / short hair (e.g. front prompt). |
| Identity observation skipped? | **Yes** — semantic reviewer hook was **not wired** in live `depsFor()` when views were generated. |
| Reviewer called? | **No** vision call; CPU technical only. |
| UI showing final scar fail? | **Misleading** — fail is from `verdictFrom(not_visible)` on unanswered semantics, not scar evidence. |

### Feminine wording in Studio

- **Stored view prompts** (`prompt.txt`): male wording (`his own right eyebrow`, short hair).
- **Card description** for views reused design-option **variation** text in some builds; for Aarav, `designOptionsFor()` with `presentation: "Indian man"` yields **his**. If **her** appeared, it was likely design-option copy from an older build or the frozen **design** `prompt.txt`, not the reference-view prompt file.

---

## Root cause

1. **`src/cli/main.ts` `depsFor()`** returned store + provider + ledger but **no `semanticReviewer`**, so `persist()` → `assessStoredImage()` recorded semantic placeholders.
2. **`assessStoredImage()`** treated must-pass `not_visible` as overall **fail** and set **`workflowState: needs_person`**, which reads like human escalation rather than **pending vision QC**.
3. **Checklist mismatch (fixed):** reference-view QC built checklist **with** `referenceView` for the reviewer hook but **without** it inside `assessStoredImage()`, so back-view face items could be re-required incorrectly on merge.

**Not root cause:** scar-side rule too strict, wrong parent, or gate allowing generation without QC-pass + Studio approval (after approval clear).

---

## Pipeline fixes (no historical rewrite)

| Area | Change |
| --- | --- |
| Workflow vision QC | `createWorkflowVisionReviewer()` in `src/qc/workflow-vision-reviewer.ts`; wired when `--live --confirm-paid` + API key (`main.ts`). **Does not re-run on existing assets.** |
| Observation state | `src/qc/observation-state.ts` — `qcDisplayStatus`, `identityObservationIncomplete`, pending vs fail |
| Reference checklist | `src/qc/reference-view-checklist.ts` + `referenceView` on `buildImageChecklist` / `assessStoredImage` — back view skips face-only must-pass checks |
| Workflow state | Semantic disconnected → `workflowState: clear` (not `needs_person`) |
| Studio | View cards show stored prompt excerpt, QC table, **pending** label when `semanticAvailable: false` |
| Prompts | `buildReferenceSheetPrompt` / `marksFacingCamera` already male for Aarav; originals untouched |

**QC strictness preserved:** `mark_side` still must-pass when face is visible; `not_visible` still blocks pass where checkable; no approval override; no `qc.json` edits on the four assets.

---

## Gate and generation history

| Item | Record |
| --- | --- |
| Execution | `exe_cbba7bc8-d833-476e-b640-64a457549715` — `reference-sheet-maker`, 4 assets |
| Trigger | Live review `onApproved` → `advancePipeline` after Studio approve on QC-pass design |
| Erroneous approve | `ast_730a131a-…` (QC fail) approved then **cleared** (`rev_clear-…`) before correct selection |
| G1 | **Not written** — views never QC-pass with vision |
| Ledger | Four `character_reference_sheet` calls on `FIRST_LIGHT_DEMO` ledger (generation only; no new QC spend in this task) |

Earlier correction report (“no reference views yet”) was true **until** `2026-12-15T11:23:33Z` Studio approve on the pass design.

---

## Tests

`npm test`: **161 tests, 0 failures.**

Added `tests/unit/aarav-reference-view-qc.test.ts` (back observability, pending vs fail, prompt serialization, stored parent lineage).

---

## Files changed (this debug)

- `src/qc/observation-state.ts` (new)
- `src/qc/reference-view-checklist.ts` (new)
- `src/qc/workflow-vision-reviewer.ts` (new)
- `src/qc/checklist-v2.ts`, `src/qc/enforce.ts`, `src/qc/gemini-reviewer.ts`
- `src/workflows/run.ts`, `src/cli/main.ts`
- `src/review/decisions.ts`, `src/review/page.ts`
- Tests: `aarav-reference-view-qc.test.ts`, plus expectation updates for observation-pending workflow state

---

## Confirmations

- **Zero new paid generation** and **no paid QC** in this debugging task.
- **Historical** `qc.json`, images, prompts, ledger rows, and design QC on all three concepts **unchanged**.
- **Next step (out of scope):** authorized re-run of vision QC on the four views (or regenerate only after explicit approval)—not executed here.

**Stopped** before expressions or costume generation.