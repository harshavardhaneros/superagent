# PRJ_1147_CALL — stage-by-stage Claude Opus QC results

**Strategy:** Controlled stage batches · packet revision `stage_by_stage_v1` · no image regeneration  
**Baseline inventory:** `outputs/PRJ_1147_CALL/STAGE_BY_STAGE_QC_EXECUTION_BASELINE.md`  
**Per-asset rows:** `outputs/PRJ_1147_CALL/STAGE_QC_INVENTORY.json`

Legend for readiness columns:

| Column | Meaning |
| --- | --- |
| Generated | Image exists on disk (current lineage) |
| Technically valid | Prep gate: no hard technical block at stage manifest |
| Semantically reviewed | Claude Opus submission for this hash in stage/corrected batch |
| QC passed | Machine verdict `pass` |
| Human approved | Studio / G1 approval (not implied by machine PASS) |
| Handoff ready | Asset Manager + G1 gates (not claimed here) |

---

## Stage 1 — Character designs

**Status:** **COMPLETE** (frozen)  
**Batch:** `prj_1147_opus_reqc_stage_character-design_2026-12-21_a7acfd35`  
**Detail:** `outputs/PRJ_1147_CALL/STAGE_01_CHARACTER_DESIGN_FREEZE.md`

| Generated | Technically valid | Semantically reviewed | QC passed | QC fail / needs_person | Blocked |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 12 | 12 | 12 | 11 | 1 | 0 |

**Genuine attention items (not packet errors):**

- `ROHAN` · `ast_da8eb426` — fail with `needs_person` because `character_traits_and_marks` is `not_visible` (body/build and “face partially covered” not verifiable in frame). Reviewer cites visible hair/eyes/skin; notes costume mismatch only as out-of-scope context.

**Preserved from earlier broad batch (`345021c2`):** Those rows remain **historical** only; Stage 1 **corrected_claude** submissions supersede for gallery effective layer when batch id matches `_stage_`.

---

## Stage 2 — Reference views

**Status:** **CONDITIONAL FREEZE** (reconciled 2026-12-21) — 26/32 PASS; 3 FAIL + 3 NEEDS_PERSON documented  
**Initial batch:** `prj_1147_opus_reqc_stage_reference-views_2026-12-21_ab459f77` (16 pass / 16 fail, preserved)  
**MEERA corrected:** `prj_1147_opus_reqc_stage_reference-views_meera_corrected_2026-12-21_ccefc997` (freeze design `ast_2e116728…` in packet; 3 pass / 1 orientation fail on profile)  
**Repairs:** `prj_1147_opus_reqc_stage_reference-views_repairs_2026-12-21_34a1028d` + smoke batches for ANANYA profile  

**Freeze / detail:**

- `outputs/PRJ_1147_CALL/STAGE_02_REFERENCE_VIEWS_FREEZE.md`
- `outputs/PRJ_1147_CALL/STAGE_02_REFERENCE_VIEWS_FINAL.json`
- `outputs/PRJ_1147_CALL/STAGE_02_QC_CORRECTION_AND_REPAIR_REPORT.md`

| Layer | Pass | Fail | Needs person (initial batch, no auto-repair) |
| ---: | ---: | ---: | ---: |
| Reconciled canonical (`STAGE_02_SLOT_RECONCILIATION.json`) | **26** | **3** | **3** NEEDS_PERSON (Studio) |

**Smoke:** ANANYA profile — Nano + Opus pipeline works (design + `edit_base` attached); two smoke children still **FAIL** strict profile QC.

**Repair batch:** 5/9 child **PASS**, 4/9 child **FAIL** (see `stage2-repair-results.json`). `repair-prompt.ts` fixed post-batch for **three_quarter** vs profile wording.

**Stage 3:** Do not start until remaining FAIL / needs_person slots are accepted or repaired.

---

## Stage 3 — Expressions

**Status:** NOT STARTED — manifest/expression slots require reconciliation with assignment; no expression images generated.

---

## Stage 4 — Costumes

**Status:** PARTIAL — authoritative v2 batch `cc36e6e8` (**8 pass / 1 fail** `VOICE_LOOK_01`). Stage re-run deferred until Stage 4 gate.

---

## Stage 5 — Props

**Status:** SMOKE ONLY — `50da9331` (phone + cassette); full prop stage not run.

---

## Stages 6–9

Locations, scene keys, storyboards, keyframes: **NOT STARTED** (storyboards/keyframes require Rishi/Charith handoffs).

---

## G1 readiness

**Not ready for production handoff.** Stage 2 repairs improved many slots but **10 canonical FAIL** and **6 needs_person** remain. Machine passes do not constitute human approval.