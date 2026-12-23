# EROS — TLL v2_simple Opus re-QC dashboard

**Date:** 2026-12-18 (post-batch)

## Endpoints

| | URL |
| --- | --- |
| Local | http://127.0.0.1:4210 |
| Public (Quick Tunnel) | <tunnel-url> |
| Live batch | `tll_v2_simple_reqc_live_2026-12-18_prep` |

**Dashboard PID:** 3041500 (unchanged this task)  
**Tunnel PID:** 3083367 (unchanged)

## Verification (post-batch)

| Check | Result |
| --- | --- |
| `GET /api/data` local | 200 — reviewed **22**, pass **17**, fail **5**, cost **2.766387** |
| `GET /api/data` public | 200 |
| Ports 4173 / 4183 | Still listening (unchanged PIDs) |
| Tunnel 4185 | PID 2897380 unchanged |

## Data sources

- Eligible/excluded inventory: dry manifest JSON
- Results: `claude-opus-reqc/tll_v2_simple_reqc_live_2026-12-18_prep/live/<assetId>.json`
- Batch totals: `cost-accounting.json` (tokens + USD)
- Submissions: `qc-verdict-submissions/*` filtered by `batchId`

## Token / cost UI

Extended summary fields (input/output/cache token totals and USD breakdown) are in `cost-accounting.json` and enriched live JSON. Restarting the port **4210** process (only) would load the latest dashboard HTML metrics for cache-cost tiles; **not done** in this task to avoid replacing the running dashboard process.

Read-only — no QC mutation from the UI.