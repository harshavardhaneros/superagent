# EROS QC watermark false-positive investigation (TLL v2_simple re-QC)

**Batch (immutable):** `tll_v2_simple_reqc_live_2026-12-18_prep`  
**Investigation artifacts:** `outputs/THE_LAST_LETTER/claude-opus-reqc/investigations/watermark-v2-calibration-2026-12-18/`

## Summary

The three Kavya exclusions were caused by **`cornerWatermark` v1** treating **hair and clothing texture in bottom corner patches** as watermarks (`stdev > 28` ∧ `mean < 150`), without requiring logo-like bimodal contrast. **No literal watermark, logo, or overlay** was found on native inspection of the three assets. **Detector v2** (`WATERMARK_DETECTOR_VERSION = "v2"`) adds exclusion rules for hair-shadow and mid-tone hair texture while retaining detection for checkerboard / micro-logo corners.

## Runtime path (watermark)

| Step | Location |
| --- | --- |
| PNG decode + measure | `apps/production/src/qc/review.ts` → `measureImage()` |
| Corner heuristic | `apps/production/src/qc/pixels.ts` → `analyzeCornerWatermark()` / `cornerWatermark()` |
| Technical checklist | `apps/production/src/qc/technical-v2.ts` → item `no_watermark` (hard fail) |
| Re-QC eligibility gate | `apps/production/src/qc/reqc-batch.ts` → `prepareReQcEvaluation()` via `technicalHardFailures` |
| Opus exclusion | Assets never reach `run-opus-image-qc.ts` when technical gate fails |

Historical batch records and costs were **not** modified.

## Excluded assets (evidence)

| Asset | Task | Dimensions | v1 | v2 | Flagged corner (v1) | v2 reason |
| --- | --- | --- | --- | --- | --- | --- |
| `ast_1fec3a06-…` | Kavya design | 864×1152 | fail | **pass** | `br` stdev 42.9, mean 123 | `excluded_mid_tone_texture` |
| `ast_071b82de-…` | Kavya design | 864×1152 | fail | **pass** | `bl`/`br` hair+shirt | `excluded_hair_shadow` / excluded |
| `ast_251a555c-…` | Kavya three_quarter | 864×1152 | fail | **pass** | `bl` stdev 31.1 | `excluded_mid_tone_texture` |

**Visual audit:** Grey studio plate; bottom corners contain **shoulder, shirt knit, and hair** against the plate—no corner logo or text.

Full per-corner metrics: `eval-matrix.json` in the investigation folder.

## Detector evaluation (labelled set)

**Limitation:** Only one confirmed **positive** control (`synthetic:watermarkPng` from `tests/integration/last-letter-repair-ladder.test.ts`). No additional production images with confirmed embedded watermarks were available; metrics are indicative, not production-grade prevalence.

| Version | TP | FP | TN | FN | Precision | Recall | Specificity |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| v1 | 0 | 3 | 3 | 1 | 0 | 0 | 0.5 |
| **v2** | **1** | **0** | **6** | **0** | **1** | **1** | **1** |

(v1 false negative on synthetic wm: corner patch mean ~174, so legacy `mean < 150` never fired; integration path still treats synthetic wm via full-frame cues in other tests.)

## v2 logic (smallest reliable change)

In each 8% corner patch:

- **Flag:** bimodal logo (`darkFrac` ∧ `brightFrac` thresholds) with legacy variance; **or** micro/checkerboard alternation (`flipRate` + minimal dark/bright fractions); **or** legacy high-variance **unless** excluded as hair-shadow (`darkFrac` high, no bright) or mid-tone hair texture (legacy with neither dark nor bright extremes).
- **Export:** `analyzeCornerWatermark()`, `WATERMARK_DETECTOR_VERSION`, and `measured.watermarkDetectorVersion` on new measurements only.

## Regression tests

- `tests/unit/watermark-detector.test.ts` — synthetic wm, Kavya exclusions, Arjun clean control, v1→v2 contrast on `ast_1fec…`
- `tests/unit/visual-qc.test.ts` — portrait corner checkerboard (unchanged)
- `scripts/qc/watermark-detector-eval.ts` — regenerates `eval-matrix.json`

**Command:** `npm test` (360 tests, pass).

## Corrective action status

- **Implemented:** v2 detector + tests + eval artifact (does **not** rewrite historical QC JSON or batch status).
- **Recommended next step:** Re-run technical QC / dry eligibility on the three Kavya assets under v2 in a **new** batch id when authorized (no Opus spend required for technical-only re-gate).