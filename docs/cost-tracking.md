# Cost tracking

Read against section C.3 of the 10 December 2026 image brief and the Gemini pricing page on 14 December 2026.

## Frozen limitations

- The JSON ledger is for this single machine. It is not a shared budget across machines.
- `usage_calculated` is token counts times the verified rate card. It is not a Google invoice. Only `--invoice` sets `invoice_confirmed`.
- PostgreSQL remains future work. `docs/migrations/001_provider_calls.sql` is not applied.
- In that future design, the Nano Banana HTTP request stays outside the database transaction. A lost response stays `needs_reconcile` and is not sent again.

## What is measured

Every live Nano Banana call goes through `provider_calls` before `fetch`:

1. Quote the call from the pricing catalog.
2. Under the ledger lock, re-read the file, then check remaining budget, the call cap, the per-call cap, and unresolved holds.
3. Reserve `estimate × 1.2`.
4. Mark the row `submitted`.
5. Call Nano Banana once.
6. Store provider usage if the JSON includes it, and set cost status.
7. Attach the asset id after the file is saved.

Mock runs are not paid and do not write a ledger row.

## Storage

There is no PostgreSQL database in this workspace. The development ledger is `outputs/<project>/provider_calls.json`. Processes on this machine share that file through an exclusive lock. It is not a budget shared by more than one machine, and it is not the production `eros_v2.provider_calls` table.

`docs/migrations/001_provider_calls.sql` is the shape to apply later. It has not been executed.

The book records `productionDatabase: false`.

## Pricing

`data/pricing/gemini-image.json` is the only price source. The adapter does not contain rates.

Verified on 14 December 2026 from [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing) for `gemini-nano-banana-3`, standard tier:

- Input: $1.50 per 1,000,000 tokens
- Text and thinking output: $7.50 per 1,000,000 tokens
- Image output: $30 per 1,000,000 tokens
- Output image tokens: 1K = 1,120, 2K = 1,680, 4K = 3,780, 8K = 11,340

The pricing page’s “$0.113 per 4K image” is a rounded equivalent. 3,780 × $30 / 1,000,000 = $0.1134. The calculator uses the token formula.

Mira’s 1K character portrait, with no reference images, reserves the image-output quote only. 1,120 × $30 / 1,000,000 = $0.0336. The 20% contingency makes the reservation $0.04032. Input-image tokens are not added when the request has no reference images. That $0.0336 figure is an estimate until usage is returned, and a usage-calculated total is still not an invoice.

Input images use 1,120 tokens only as the Cloud model page’s default HIGH figure. That part of the estimate is labelled `documented_default`, not actual usage. Text-input tokens and thinking tokens are not estimated, because this process has no tokenizer and Google does not publish a thinking-token count for `medium`.

Account discount defaults to `1` (no discount). A different discount belongs on the pricing record as `list price × discount`. Old records stay in the catalog with `effectiveTo` so a historical quote can be repeated.

An unknown or unverified model cannot reserve a call.

## Estimate, usage calculation, and invoice

| Field | Meaning |
| --- | --- |
| `estimatedCostUsd` | Pre-call quote. Never copied into `finalCostUsd`. |
| `finalCostUsd` | Set for `usage_calculated` or `invoice_confirmed` only. |
| `costStatus: estimated` | Quote exists, or the response lacked a full token split. |
| `costStatus: usage_calculated` | Provider returned image-output tokens, input tokens, and thinking or text-output tokens, and the verified rate card was applied. Google does not return a dollar amount. This is not an invoice. |
| `costStatus: invoice_confirmed` | A person passed `--invoice` with a dollar amount from a provider invoice. The ledger never infers this from token math. |
| `costStatus: unknown` | Timeout, lost response, safety refusal, empty image, or a failure that did not say it was free. |
| `costStatus: not_metered` | Explicit rejection before a charge (`failed_unbilled`), or a mock. |

`billingConfidence` uses the same split: `estimated`, `usage_calculated`, `invoice_confirmed`, or `unknown`. Reports show invoice dollars in `invoiceConfirmedUsd` / `confirmedUsd` and rate-card dollars in `usageCalculatedUsd`. `projectSpendUsd` adds those settled amounts to succeeded estimates and to failed billed attempts. Unresolved reservations stay in `reservedUsd` or `unreconciledUsd` and are not treated as spend.

Token fields are `actual` only when that field was on the response. Otherwise they are `unavailable` or, for the pre-call image schedule, `estimated`.

## Failures

| Situation | State | Reservation |
| --- | --- | --- |
| Budget, cap, or missing price | No provider call. `BudgetRejected` writes no row. | None |
| HTTP 4xx / 429 after submission | `failed_unbilled` | Released |
| Timeout, network error, safety refusal, no image | `needs_reconcile` | Kept |
| Person attests a charge on a failure | `failed_billed` via settle or reconcile | Kept until an invoice or a usage-calculated final is entered. Until then the attempt still counts in `projectSpendUsd` and in cost per accepted image. |
| Success with a full token split | `succeeded` / `usage_calculated` | Reservation released. The final is usage-calculated, not invoice-confirmed. |
| `character --live` or `reference-sheet --live` finds `reserved`, `submitting`, or `submitted` | `needs_reconcile` before the workflow runs | Kept. The provider is not called again. Running recovery twice does not add a second audit entry. |
| Success without a full token split | `succeeded` / `estimated` | Held down to the estimate (the 20% contingency is released) |

The client does not retry a timeout or a lost body. A repair is a new ledger row and a new reservation.

`npm run eros -- reconcile --project FIRST_LIGHT_DEMO --call <id> --state failed_unbilled --invoice --final-usd 0 --note "invoice shows no charge"` writes an audit entry and marks the amount invoice-confirmed. `--final-usd` without `--invoice` is rejected. The note is required.

Any unresolved call (`reserved`, `submitting`, `submitted`, `needs_reconcile`, or `needs_person`) for the same project, workflow step, and target blocks a new reservation, including a new attempt number and a rewritten prompt. A completed row also blocks an exact repeat of its attempt and prompt hash, except `failed_unbilled`. Reconciliation that would release a `failed_billed` call, or lower a positive usage-calculated or invoice amount, is rejected and the rejection is written to the audit trail. Repeating a reconciliation that does not change the money writes an audit entry and leaves the amounts as they are.

`character --live` and `reference-sheet --live` run recovery before the workflow. `executePaidCall` runs it again, so a workflow cannot skip it. Read-only commands such as `budget` and `costs` do not rewrite unresolved rows.

## Filesystem assumptions

The JSON ledger is one file on a local POSIX filesystem. A commit writes a temporary file in the same directory, `fsync`s that file, and renames it onto `provider_calls.json`. Renaming within one directory replaces the old name in one step, so a crash during the temporary write leaves the previous ledger. After the rename, the directory is `fsync`ed when the filesystem allows it. A directory that rejects that call does not undo the rename.

This is not a database. A power loss after the rename and before the directory entry is durable can still drop the newest file on some filesystems. Two computers that do not share this file can both spend the budget. The lock is an exclusive directory containing the owner process id. A live owner is not removed. A directory with no owner file is removed only after it is one second old, so a process that has just created the lock is not interrupted. A dead owner is removed without deleting the ledger. The lock is not safe on a filesystem where creating a directory is not atomic.

## PostgreSQL, when a shared database exists

`docs/migrations/001_provider_calls.sql` is not applied. The future database reserves budget inside a transaction with `SELECT FOR UPDATE` on the project budget, a unique partial index for unresolved calls, and an audit row for every reconciliation. The Nano Banana HTTP request stays outside that transaction. A committed reservation followed by a lost response becomes `needs_reconcile`. It is not rolled back by the database, and it is not sent again automatically.

## Budget and G2

Remaining = project budget − held reservations − invoice-confirmed finals − usage-calculated finals.

These buckets add back to the budget: remaining, open reservations, estimated outstanding, unreconciled, invoice-confirmed, usage-calculated, and the hold on failed billed calls that are not yet settled. Missing token counts stay null in reports. They are not shown as zero.

Each paid call must fit `quote + 20%` into that remainder, and must fit `NANO_BANANA_MAX_CALLS`.

G2 uses the same 20% rule on top of a P90 of at least five succeeded calls for that model and resolution. With fewer samples the basis is `conservative_pricing` (the verified quote, not invented history). `npm run eros -- budget` prints whether that amount still fits.

## Reports

`costs`, `usage`, and `budget` read the ledger. They do not keep a second counter.

- `--by-step` groups workflow steps.
- `--details` lists each call.
- `--export csv` and `--export json` print the rows. `--out path` also writes a file.
- Filters: `--step`, `--model`, `--resolution`, `--state`.

USD is the accounting currency. INR is added only when `EROS_USD_INR_RATE`, `EROS_USD_INR_SOURCE`, and `EROS_USD_INR_AS_OF` are all set, and it does not replace the USD figures.

There is no Studio dashboard in this workspace. The CLI JSON is the contract a later dashboard should call: project summary, step rows, and generation rows from `src/cost/report.ts`.

## Secrets

The ledger stores a prompt hash, not the prompt. Error text is scrubbed for `AIza…` keys and `x-goog-api-key`. The API key is not written to `provider_calls.json`.
