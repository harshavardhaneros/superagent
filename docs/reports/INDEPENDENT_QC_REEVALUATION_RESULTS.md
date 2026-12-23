# Independent QC re-evaluation results

**Date:** 2026-12-17  
**Paid API calls:** **0**  
**Historical `assets/*/qc.json`, prior `qc-evaluations/*`, G1, approvals, ledger:** **unchanged** (append-only batch under `independent-qc-reeval/`)

---

## Dry-run inventory

### The Last Letter (`fixtures/the-last-letter/project.json`)

| Metric | Count |
|--------|------:|
| Total current image assets | 25 |
| With prior QC on disk | 25 |
| Missing QC | 0 |
| Cache hits (provenance + hash + checklist) | 0 |
| Eligible for new local independent QC | 25 |
| Paid API calls | 0 |

### First Light Demo (synthetic, non–Last Letter)

| Metric | Count |
|--------|------:|
| Total current image assets | 11 |
| With prior QC | 11 |
| Eligible for new local QC | 11 |
| Paid API calls | 0 |

---

## Execute batch (sample)

**Command:**  
`node --experimental-strip-types scripts/independent-qc-reeval.ts --execute --max-assets 1 --fixture fixtures/the-last-letter/project.json`

| Field | Value |
|--------|--------|
| Batch ID | `iqc_2026-12-17T06-23-26-847Z_4dd35f83` |
| Output dir | `outputs/THE_LAST_LETTER/independent-qc-reeval/iqc_2026-12-17T06-23-26-847Z_4dd35f83/` |
| Assets evaluated | **1** (of 25 eligible; CPU inference ~111s per asset) |
| Paid API calls | **0** |
| Reviewer config | `local_cpu_qwen3vl:f982a07559d4a2f6c8744d840bf6fccab30eea96` |

### Evaluated asset

| Asset ID | Verdict | Workflow state | Semantic runtime | Notes |
|----------|---------|----------------|------------------|-------|
| `ast_1fec3a06-8271-4556-84d4-f2dfa502a696` | **fail** | **needs_person** | ready | Technical `no_watermark` fail; semantic items ran via CPU reviewer |

**Per-item provenance** in batch JSON includes `evaluationTool: "image_measurement"` for deterministic checks and `independent_reviewer` for semantic checks. Face comparison: `null` (`UnconfiguredFaceScorer`).

Full batch: run without `--max-assets` when time permits; cache skips assets after provenance is written on workflow `persist()`.

---

## Comparison to historical QC

Prior runs may show Gemini / `source: "vision"` in older evaluations. This batch is a **new evaluation identity** with local CPU reviewer and does not rewrite historical rows.

---

## Script fix

Asset filter now uses `mimeType.startsWith("image/")` (fixed zero-asset dry-run).

## Local reviewer robustness

CPU `collectSemanticAnswers` now sanitizes invalid `mark_side` / `identifying_marks_own_side` evidence the same way as Gemini (`markSideUncertifiedEvidence` → certified `not_visible`), so validation does not abort the batch.

---

## Limitations

- Full 25-asset TLL batch is not complete in this session (1/25 executed).
- **FaceScorer:** not configured in production tree.
- Re-QC does not change G1, studio approvals, or cost ledger.
- Live CPU model was exercised on one asset; remaining assets follow the same path when the batch continues.