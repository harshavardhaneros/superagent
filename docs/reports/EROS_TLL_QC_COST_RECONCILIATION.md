# TLL QC cost reconciliation

**Batch:** `tll_full_25_opus_reqc_v2_2026-12-18_live`  
**Implementation:** `apps/production/src/qc/claude-code/opus-pricing.ts`  
**Pricing file:** `data/pricing/claude-opus-5-5.json`

## Finding

Dashboard component costs (input/output/cache read/cache creation) sum to a **token-derived total** using published per-million rates. **Claude Code `total_cost_usd` (provider)** is often **much lower** than that sum.

**Example — Arjun profile `ast_1f319809…`:**

| Field | USD (approx) |
|---|---:|
| Input | 0.0003 |
| Output | 0.0132 |
| Cache read | 0.0791 |
| Cache creation | 0.3627 |
| **Token-derived sum** | **~0.455** |
| **Provider total (`totalActualUsd`)** | **0.1095** |
| **Δ (provider − derived)** | **~−0.346** |

## Interpretation (not assuming which is “wrong”)

- **Authoritative billable amount for the session:** `providerReportedCostUsd` when present (`usageSource: provider_total`).
- **Token-derived breakdown:** supplementary estimate from `data/pricing/claude-opus-5-5.json`; may not include Claude Code bundling, promotions, or different cache accounting.
- **Do not double-count cache tokens** as both full input and cache-read in provider total — provider total is an opaque bundle.

## Code change

`computeOpusTokenCost` now exports `reconciliationDeltaUsd = providerReportedTotalUsd − tokenDerivedTotalUsd`.

Dashboard modal shows token-derived sum, provider total, and Δ.

## Historical records

Prior batch `tll_v2_simple_reqc_live_2026-12-18_prep` costs **unchanged**. This reconciliation is additive documentation + UI clarity; no rewrite of stored live JSON.