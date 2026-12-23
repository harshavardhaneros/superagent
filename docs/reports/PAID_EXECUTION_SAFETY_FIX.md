# Production safety fix — unauthorized paid repair (2026-12-16)

## Incident

A live `POST /api/repair-ladder` smoke test on a `--live --confirm-paid` Studio server executed Nano Banana + vision QC **without** an operator authorization step.

## Root cause

`POST /api/repair-ladder` ran `onRepairLadder` whenever `live` was true. Any HTTP client (curl, test helper, page load side effect) could spend.

## Fix summary

1. **`PaidExecutionAuthRegistry`** — single-use grants (15m TTL), repair in-flight lock, audit log `paid-execution-audit.jsonl`.
2. **`POST /api/paid-execution/authorize`** — phrase-checked grant issue (no provider).
3. **`GET /api/repair-ladder/preflight`** — dry-run estimates only.
4. **`POST /api/repair-ladder`** — requires `paidExecutionCapable` + valid **repair** grant + `operatorAck: true`.
5. **`POST /api/advance`** and **`POST /api/stage-action`** — require **generation** grant when paid-capable.
6. **Studio UI** — Authorize → Run repair; generation buttons prompt for `AUTHORIZE PAID GENERATION`.
7. **`POST /api/decisions` approve** — unchanged explicit human step (records decision, then may advance via `onApproved`).

Smoke tests, GET, ladder seeding, and preflight **never** call providers.

## Verification

- `tests/integration/paid-execution-auth.test.ts` (403 without grant, single-use grant, in-flight block, advance gate, preflight).
- Full suite: **244** tests, mock provider only.
- Entry-point audit: [`PAID_EXECUTION_ENTRY_POINTS.md`](./PAID_EXECUTION_ENTRY_POINTS.md).

## Remote Studio

```bash
# Terminal 1 — live Last Letter Studio (no spend until you authorize in UI)
EROS_OUTPUT_ROOT=outputs EROS_REVIEW_BIND=0.0.0.0 \
  EROS_DEVELOPMENT_MODE=true NANO_BANANA_ALLOW_PAID=true \
  npm run eros -- review --fixture fixtures/the-last-letter/project.json --live --confirm-paid --port 4173

# Terminal 2 — public HTTPS URL (requires cloudflared)
./scripts/studio-cloudflare-tunnel.sh 4173
```

Open `/the-last-letter` on either `http://127.0.0.1:4173` or the trycloudflare URL.

## Last Letter production data

No ledger or asset files were modified by this code change. Approve replacement `ast_c56c142d-…` in Studio when ready.