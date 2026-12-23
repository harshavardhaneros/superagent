# TLL full 25-image Opus re-QC — execution

**Live batch:** `tll_full_25_opus_reqc_v2_2026-12-18_live`  
**Dry manifest:** `tll_full_25_opus_reqc_v2_2026-12-18`  
**Historical batch (unchanged):** `tll_v2_simple_reqc_live_2026-12-18_prep`

## Profile

- Checklist profile: `full_25_opus_reqc`
- Watermark detector: **v2** (`WATERMARK_DETECTOR_VERSION`)
- Canonical identity: `EROS_QC_CANONICAL_DESIGN_IDENTITY=1`
- Model: **claude-opus-5-5** (login auth)
- `persistAssetQc: false` — append-only submissions; historical `qc.json` untouched

## Stages

1. **Dry prepare** — `scripts/batch/tll-full-25-opus-reqc-dry-run-prepare.ts` → 25/25 `dryRunReady`, 0 technical exclusions under v2.
2. **Smoke** — one design asset (`ast_75b64bae…`) — pass, correct `character_design_opus_reqc_v1` items.
3. **Full run** — `scripts/batch/tll-full-25-opus-reqc-execute.ts` — **25/25** Opus reviews completed.

## Runtime validation

- Staged plugin copies `qc-judgement` + `reference-sheets` (`session-profile.ts`).
- Design checklist items: `character_traits_and_marks`, `character_design_consistency`.
- Reference/expression: `character_identity`, `requested_view_match` / `requested_expression_present`.

## Dashboard

- Port **4210** restarted with new `dashboard-binding.json` (same Cloudflare tunnel; PID in `outputs/tll-v2-reqc-dashboard.meta.json`).