# THE LAST LETTER — production dashboard publication

## Build

- **Dashboard build ID:** `2026-12-18-tll-production`
- **Data loader:** `src/review/tll-v2-reqc-dashboard-data.ts` overlays production batch + adjudications + repairs on historical live batch.

## URLs

| Endpoint | Status (this session) |
|----------|------------------------|
| http://127.0.0.1:4210 | **Verified** — `build: 2026-12-18-tll-production`, 25 rows, production verdict columns populated |
| <tunnel-url> | Tunnel unchanged (same port 4210); local API confirmed after **single** process reload on 4210 — no new tunnel |

Ports **4173** and **4183** were not modified.

## Display rules (verified locally)

1. Sections order: Character Design → Reference Views → Expression Sets.
2. **Kavya profile** (`ast_a1a06b05…`): historical fail, production fail, repair child side-by-side (`ast_6fd21fed…`, `repair_qc_failed`).
3. **Kavya design** (`ast_0c19519e…`): scar child `ast_f4a114d0…` side-by-side with parent via `repairSmoke`.
4. **Arjun** profile / three-quarter: adjudicated pass shown separately from historical and production Opus fails.
5. **Uncertain** three-quarters (`ast_251a555c…`, `ast_c56c142d…`): `humanReviewRequired: true`.

## Config on disk

`outputs/THE_LAST_LETTER/production-executions/tll_production_2026-12-18/dashboard-config.json` binds:

- `historicalLiveBatchId`: `tll_full_25_opus_reqc_v2_2026-12-18_live`
- `productionReqcBatchId`: `tll_production_full_reqc_2026-12-18_live`