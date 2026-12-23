# TLL full 25-image Opus re-QC — costs

**Live batch:** `tll_full_25_opus_reqc_v2_2026-12-18_live`  
**Source of truth:** `outputs/THE_LAST_LETTER/claude-opus-reqc/tll_full_25_opus_reqc_v2_2026-12-18_live/cost-accounting.json`

## Batch totals (provider-reported via Claude Code `total_cost_usd`)

| Field | Value |
| --- | --- |
| Images attempted | 25 |
| Images succeeded | 25 |
| **Total actual USD** | **2.819712** |
| Total input tokens | 450 |
| Total output tokens | 5,200 |
| Total cache-read tokens | 1,332,191 |
| Total cache-creation tokens | 475,016 |

Pricing: `data/pricing/claude-opus-5-5.json` via `computeOpusTokenCost`.

**Historical batch** `tll_v2_simple_reqc_live_2026-12-18_prep` total **USD 2.766387** — **not modified**.

Each `live/ast_*.json` includes per-image `tokens`, `cost` breakdown, and `usageSource`.