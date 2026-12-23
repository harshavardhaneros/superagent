# THE LAST LETTER — production QC and repair costs

**Rollup:** `outputs/THE_LAST_LETTER/production-executions/tll_production_2026-12-18/cost-rollup.json`

## Totals (this execution only)

| Operation | USD (authoritative where noted) |
|-----------|----------------------------------|
| Production 25-image Opus re-QC | **2.794583** (sum of provider `totalActualUsd` per live JSON) |
| Scar repair lifecycle (prior smoke, not re-run) | **0.1455336** |
| Profile repair lifecycle | **0.1886397** |

Historical Opus batches (`tll_full_25_opus_reqc_v2_2026-12-18_live`, prep batch, etc.) are **not** rewritten.

## Production re-QC token accounting

Per-image JSON under `claude-opus-reqc/tll_production_full_reqc_2026-12-18_live/live/` includes:

- `tokens.input`, `tokens.output`, `tokens.cacheRead`, `tokens.cacheCreation`
- `cost.tokenDerivedTotalUsd` vs `cost.providerReportedTotalUsd` (reconciliation delta)
- `cost.totalActualUsd` — **billable** (provider total when present)

Batch summary: `claude-opus-reqc/tll_production_full_reqc_2026-12-18_live/cost-accounting.json`.

## Profile repair breakdown

| Line | USD |
|------|-----|
| Nano Banana generation (`c896d84d-46e6-45ae-8cad-b5ea5d808a8e`) | 0.0672075 |
| Post-repair Opus (`qcsub_1797592187839_ast_6fd2`) | 0.1214322 |
| **Lifecycle** | 0.1886397 |

## Scar repair breakdown (verified, not re-executed)

| Line | USD |
|------|-----|
| Generation (`bbd74c6e-a5b3-4a2a-933f-fe96d9fb0cf2`) | 0.03528 |
| Post-repair Opus | 0.1102536 |
| **Lifecycle** | 0.1455336 |