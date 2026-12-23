# TLL QC dashboard (audit + full-25 batch)

## URLs

- http://127.0.0.1:4210  
- <tunnel-url>  

## Current binding

- Live: `tll_full_25_opus_reqc_v2_2026-12-18_live`
- Dry: `tll_full_25_opus_reqc_v2_2026-12-18`
- Historical batch id shown in header (prep run) — not merged into cards

## Layout

1. Character design options (6)  
2. Reference views (9)  
3. Expression sets (10)  

## Audit overlays (Dec 2026)

When `repair-campaigns/tll_repair_campaign_2026-12-18_audit/qc-verdict-audit.json` exists:

- Card subtitle shows **`validatedClassification`** (e.g. `confirmed_repairable_failure`).
- Modal shows cost **reconciliation Δ**, checklist label mismatch note for design assets, semantic answers, tokens.

Repair status remains `not executed` until generation runs under the repair campaign.

## Not modified

Ports 4173, 4183, tunnels, prep batch data.