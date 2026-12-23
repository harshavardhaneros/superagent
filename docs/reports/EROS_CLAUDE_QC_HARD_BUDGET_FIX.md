# EROS Claude QC hard budget fix

**Date:** 2026-12-17

## Original overspend bug

Batch `tll_ak_2026-12-17T10-58-13-965Z_0274da0f` authorized **USD 3.00**. Runner checked `spent >= budget` only **before** each `runOpusImageQc`. After the first review (~USD 1.92), the second review started because spend was recorded **after** the session completed, allowing total ~**USD 3.42**.

## Reservation design

**Module:** `src/qc/claude-code/qc-budget-reservation.ts`

- `QcBudgetReservationLedger(capUsd)` tracks `spentUsd` and `reservedUsd`.
- `reserve(estimateUsd)` runs on a serialized promise chain (prevents concurrent double booking in one process).
- Before spawning Claude Code, `runOpusImageQc` calls `reserve` (default estimate **USD 2** via `EROS_CLAUDE_QC_REVIEW_RESERVE_USD` / `EROS_CLAUDE_QC_REVIEW_ESTIMATE_USD`).
- On completion: `reconcile(actualUsd)`; if provider cost missing, **conservative** charge = estimate.
- On throw before billing: `release()`.
- Second review with cap USD 3 and estimate USD 2 is **blocked** while first hold is open.

## Integration

| Caller | Change |
| --- | --- |
| `src/qc/claude-code/run-opus-image-qc.ts` | Optional `budgetLedger`; pre-reserve gate; reconcile/release |
| `scripts/tll-arjun-kavya-reqc.ts` | Shared ledger per batch |
| `scripts/claude-opus-reqc-execute.ts` | Shared ledger per manifest execution |

Legacy path without `budgetLedger` now rejects when `spent + reserveUsd > cap` (not only `spent >= cap`).

## Tests (mocked USD)

`tests/unit/qc-budget-reservation.test.ts`

- First reservation ok; second blocked at cap 3 with estimate 2
- Reconcile frees reservation and records spend
- Concurrent `reserve` calls: only one succeeds
- `release` after simulated pre-billing failure

## Historical records

No changes to past cost ledgers or submission JSON. Future runs append new submissions only.