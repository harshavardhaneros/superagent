# TLL full 25-image Opus re-QC — dashboard

## URLs

- **Local:** http://127.0.0.1:4210
- **Public:** <tunnel-url>

## Binding (current)

- **Dry manifest:** `outputs/THE_LAST_LETTER/claude-opus-reqc/tll_full_25_opus_reqc_v2_2026-12-18/batch-manifest.json`
- **Live batch:** `tll_full_25_opus_reqc_v2_2026-12-18_live`
- **Meta:** `outputs/tll-v2-reqc-dashboard.meta.json` (PID, port)

## Layout (build `2026-12-18-tll-full-25-sections`)

Sections in order:

1. **Character design options** (6 cards)
2. **Reference views** (9 cards)
3. **Expression sets** (10 cards)

Each card: character, stage, verdict badge, **actual cost**, image preview. Click opens modal with semantic checks, technical note, token/cost breakdown, canonical design reference id.

Header summary: total 25, reviewed, pending, pass/fail, needs_person, technical exclusions, cumulative USD, token totals.

Historical batch id shown as read-only reference; results are not merged with `tll_v2_simple_reqc_live_2026-12-18_prep`.