# EROS — TLL 22-image Opus re-QC integrity

**Date:** 2026-12-18

## Append-only QC

- **22** new submissions under `outputs/THE_LAST_LETTER/qc-verdict-submissions/` with `batchId: "tll_v2_simple_reqc_live_2026-12-18_prep"`.
- `persistAssetQc: false` — per-asset authoritative `qc.json` files **not** overwritten by this batch.
- Post-batch preflight: **`historical_qc_json_unchanged: true`** (SHA-256 vs dry manifest `integrityBefore`).

## Excluded assets

Unchanged and **not** reviewed by Opus:

- `ast_1fec3a06-8271-4556-84d4-f2dfa502a696` — `no_watermark`
- `ast_071b82de-0812-42e6-b94a-32443c48cb05` — `no_watermark`
- `ast_251a555c-db75-4bf3-92ce-c37c45712663` — `no_watermark` (three_quarter reference)

No technical bypass, no image regeneration, no hash changes.

## G1 / assets / costs

- G1 artifact hash: not modified in this run.
- Asset image bytes: not modified.
- Historical submissions: preserved; new files appended only.
- Nano Banana / generation ledger: no new generation calls.

## Batch artifacts (new only)

- `outputs/THE_LAST_LETTER/claude-opus-reqc/tll_v2_simple_reqc_live_2026-12-18_prep/live/*.json`
- `.../cost-accounting.json`
- `.../live-execution-summary.json`