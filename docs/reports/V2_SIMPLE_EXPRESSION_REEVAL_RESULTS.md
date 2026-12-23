# v2_simple expression vision re-evaluation — results

**Authorized:** `AUTHORIZE PAID VISION QC`  
**Checklist:** `v2_simple`  
**Canonical batch:** `evq_2026-12-16T11-29-27-967Z_6b7ed433` (10 assets; 3 from run `evq_2026-12-16T11-27-56-164Z_2ccdb88d` + 7 from `evq_2026-12-16T11-29-27-967Z_6b7ed433`)  
**Pointer:** `expression-vision-reeval/latest-v2-simple-batch.json`  
**Historical v1 batch unchanged:** `evq_2026-12-16T10-23-24-158Z_3a79de19`  
**Authoritative `qc.json` / G1 / promotions:** not modified  

## Summary

| v2_simple verdict | Count |
|-------------------|------:|
| pass | **10** |
| fail | 0 |
| needs_person | 0 |

## v1_detailed vs v2_simple

| Image | v1 batch | v2 identity | v2 expression | v2 final |
|-------|----------|-------------|---------------|----------|
| Arjun sad | fail | pass | pass | **pass** |
| Kavya sad | fail | pass | pass | **pass** |
| Kavya happy | fail | pass | pass | **pass** |
| All other 7 | pass | pass | pass | **pass** |

Notable shifts vs v1:
- **Kavya sad** — v1 fail (`expression_eyes` / teardrop); v2 judges overall sadness only.
- **Kavya happy / Arjun sad** — v1 fail with validator cascade; v2 uses two semantic checks without `mark_side`.

## Ledger

Prior `needs_reconcile` rows from v1 (`919af9b1…`, `85fab396…`) were closed via `eros reconcile` so the new batch could reserve budget.

## Dashboard

`/the-last-letter/expression-qc` shows v2 status per card when `latest-v2-simple-batch.json` is present (not authoritative QC).