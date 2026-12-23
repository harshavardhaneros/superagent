# Paid execution entry points — audit (2026-12-16)

## Safety model (after fix)

| Layer | Behavior |
| --- | --- |
| `--live` | Non-mock provider + ledger wiring |
| `--confirm-paid` | Enables **paid-capable** Studio (`paidExecutionCapable`) |
| **Grant** | Required before **repair**, **`POST /api/advance`**, **`POST /api/stage-action`** (expressions) |
| **Studio approve** (`POST /api/decisions` approve) | Explicit human action; may call `onApproved` → generation without a separate grant (documented operator step) |
| **GET / HTML / seed ladder** | Never spends; metadata only |
| **Mock provider / tests** | No HTTP provider calls |

Confirm phrases (server-validated):

- Repair: `AUTHORIZE PAID REPAIR`
- Generation (advance / stage): `AUTHORIZE PAID GENERATION`

Grants are **single-use**, **15-minute TTL**, audited to `outputs/<project>/paid-execution-audit.jsonl`.

---

## HTTP routes (`src/review/server.ts`)

| Route | Paid? | Gate |
| --- | --- | --- |
| `GET /`, `/the-last-letter`, assets | No | Static read |
| `GET /api/review-state` | No | JSON packet |
| `GET /api/repair-ladder/preflight` | No | Estimates + plan only |
| `POST /api/paid-execution/authorize` | No | Issues grant only (no provider) |
| `POST /api/repair-ladder` | **Yes** | Grant + `operatorAck` + live hook |
| `POST /api/advance` | **Yes** | Generation grant |
| `POST /api/stage-action` | **Yes** | Generation grant |
| `POST /api/decisions` | If `onApproved` generates | Human approve (no extra grant) |
| `POST /api/creative-acceptance` | No | Metadata |
| `POST /api/identity-mark-verification` | No | QC evidence |
| `POST /api/views/generate` | **Blocked 409** | Always refused |

---

## CLI (`src/cli/main.ts`)

| Command | Paid? | Gate |
| --- | --- | --- |
| `review --live --confirm-paid` | Capable | Repair needs Studio grant |
| `character`, `reference-sheet`, … `--live` | **Yes** | `--confirm-paid` + ledger |
| `approve` | **Yes** | CLI explicit |
| Scripts / tests | No | Mock provider |

---

## Workflow core

| Function | Paid when |
| --- | --- |
| `generateOnce` | Non-mock provider → `executePaidCall` |
| `executePaidCall` | `ProviderCallBook.reserve` |
| `executeVisionPaidCall` | Vision ledger |
| `runRepairLadderForSlot` | Only after server grant + `authorizeRepair: true` |
| `ensureRepairLadderForSlot` | **Never** (filesystem metadata) |
| `advancePipeline` | When caller runs real deps |

---

## Tests

`tests/integration/paid-execution-auth.test.ts` — unauthorized repair → **403**, no hook; grant → one run; replay → **403**; preflight dry-run.

No paid calls in these tests (mock `onRepairLadder` only).

---

## Remote access (Studio UI)

Use Cloudflare Tunnel (no code change required):

```bash
./scripts/studio-cloudflare-tunnel.sh 4173
```

Requires `cloudflared` installed; prints a public `*.trycloudflare.com` URL to the live Studio server.