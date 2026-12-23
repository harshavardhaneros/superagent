# Dashboard activation (port 4210)

## Restart (authorized)

| Before | After |
|---|---|
| PID **3265636** · `start-tll-v2-reqc-dashboard.ts` on **4210** | PID **3328998** (same command line) |

Tunnel **not** recreated; Cloudflare URL unchanged: `<tunnel-url>`

## Build

`2026-12-18-tll-scar-repair-smoke` (meta tag `eros-tll-v2-reqc-build`)

## New UI/data

- Audit summary counts (Opus vs independent A/B/C/D).
- Dual verdict + independent assessment in card modal.
- Kavya design card: scar repair smoke — original vs repaired images, costs, post-repair Opus verdict.

## Verification

- Local: `http://127.0.0.1:4210` → HTTP **200**
- `/api/data` includes `repairSmoke` on `ast_0c19519e…`
- Ports **4173** / **4183** not touched.