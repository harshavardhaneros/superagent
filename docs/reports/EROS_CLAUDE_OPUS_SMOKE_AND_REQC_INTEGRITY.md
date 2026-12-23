# Smoke + re-QC integrity verification

**Date:** 2026-12-17

## Historical QC submissions

| File | SHA-256 | Modified |
| --- | --- | --- |
| `qcsub_1797505136801_ast_d305.json` | `2a7306d7…` | **No** |
| `qcsub_1797505171558_ast_661f.json` | `89bada2a…` | **No** |

## New append-only submissions

| File | Purpose |
| --- | --- |
| `qcsub_1797506136558_ast_d305.json` | Smoke + Kavya re-QC |
| `qcsub_1797506287556_ast_661f.json` | Arjun re-QC (after retry) |

## Cost ledger (this task)

| Metric | USD |
| --- | --- |
| Authorized cap | 8.00 |
| Reserve per review | 2.10 |
| Total reconciled spend | **0.6025** |
| Remaining | **7.3975** |

Sessions: 3 billed Claude Code runs (smoke/Kavya, Arjun attempt 1, Arjun attempt 2). Cap respected.

## `qc.json` / G1

Integrity snapshot before/after in `execution-summary.json` — **`qc.json` hashes unchanged**; **G1 hash unchanged**.

## Ports

| Port | Before | After |
| --- | --- | --- |
| **4173** | `127.0.0.1` pid **2524905** | **Same** (untouched) |
| **4183** | `127.0.0.1` pid **2758637** | **Same** (not restarted) |

## Dashboard

- URL: http://127.0.0.1:4183  
- `/api/data` shows **latest** submissions for both characters (`qcsub_1797506136558`, `qcsub_1797506287556`)  
- Running instance still bound to batch `tll_ak_2026-12-17T10-58-13-965Z_0274da0f` — **live cost totals on UI may reflect old batch** until restarted with new `--batch`  
- Accurate export: `outputs/THE_LAST_LETTER/claude-opus-reqc/tll_smoke_reqc_2026-12-17T11-14-55-948Z_46cb7c80/dashboard-export.json`  
- Code updated for `submissionHistory` + multi-file live costs (effective on next dashboard start)

## Code fixes during run

- `QC_EVIDENCE_LIMITS.max` 300 → **400**; clearer validation error  
- `qc-reviewer.md`: document 8–400 character evidence  
- `QcBudgetReservationLedger.restoreSpent()` for batch continuation