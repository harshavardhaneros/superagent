# The Last Letter — Pre-Generation & Paid-Run Readiness

**Date:** 2026-12-16 (updated for creative acceptance + reference repair ladder)  
**Scope:** No paid provider calls in verification passes. Historical `outputs/THE_LAST_LETTER` assets, seven Studio approvals, and QC rows were not reset.

**See also:** [THE_LAST_LETTER_CREATIVE_ACCEPTANCE_REPORT.md](./THE_LAST_LETTER_CREATIVE_ACCEPTANCE_REPORT.md) — creative acceptance, Kavya `three_quarter` blocker, **automatic QC repair ladder**, G1, and **239/239** tests.

---

## Commands run (latest)

| Command | Result |
| --- | --- |
| `npm run typecheck` | Pass |
| `npm test` | **239/239** pass |
| `node --experimental-strip-types scripts/the-last-letter-paid-preflight.ts` | Pass (`readyForPaidRun: true` in this environment) |
| `node --experimental-strip-types scripts/the-last-letter-studio-browser-check.ts` | All layout/stage HTTP checks pass |

---

## A. Hash-bound Studio approval audit (implemented)

| Change | Location |
| --- | --- |
| `approval.approvedSha256` on approve | `src/schemas.ts`, `src/review/decisions.ts` |
| Audit field `approvedSha256` | `ReviewAuditEvent` in `src/review/decisions.ts` |
| `isStudioApproval` requires `lineage: current` and hash match when bound | `src/workflows/gates.ts` |
| `studioApprovalHashMismatch()` + `sheetStartBlock` hash guard | `src/workflows/gates.ts` |
| Stale lineage clears `approved` → `pending` on dependents | `src/storage/fs-store.ts` `writeLineage` |

**Backward compatibility:** Approvals with `channel: studio` but **no** `approvedSha256` (historical Meera/Aarav/etc.) still count as Studio approval. New approvals from `recordReviewDecision` always record the hash.

**Tests:** `tests/integration/last-letter-readiness-audit-ledger.test.ts` — audit JSONL, hash mismatch blocks `selectedDesign` / sheet start, legacy approvals unchanged.

---

## B. Provider-call accounting (Last Letter)

### Nano Banana 3 (images + repairs)

- Unchanged path: `executePaidCall` → `provider_calls.json` via `ProviderCallBook`; `providerCallId` on assets.
- Mock provider skips ledger (`generateOnce`); paid CLI/script uses non-mock client.

### Gemini 3.1 Pro Preview (vision QC)

| Change | Location |
| --- | --- |
| `executeVisionPaidCall` — reserve → one HTTP call → settle; ambiguous → `needs_reconcile`, **no retry** | `src/cost/vision-gate.ts` |
| Ledger rows `provider: "gemini-vision"`, `workflowStep: "vision_qc"`, `assetId` set | `src/cost/ledger.ts` |
| Workflow reviewer uses ledger when passed | `src/qc/workflow-vision-reviewer.ts` |
| `visionProviderCallId` on QC evaluation JSON | `src/qc/enforce.ts`, `src/workflows/run.ts` |
| CLI + design-phase script pass `ledger` into vision reviewer | `src/cli/main.ts`, `scripts/the-last-letter-design-phase.ts` |

**Tests:** `last-letter-readiness-audit-ledger.test.ts` — mocked `fetchImpl`: one `nano-banana` + one `gemini-vision` row per design; ambiguous JSON → single fetch, `needs_reconcile`.  
**Also covered elsewhere:** `pre-paid-safety.test.ts`, `ledger-hardening.test.ts`, `cost-tracking.test.ts` (timeouts, quarantine, no resubmit).

**Gap:** End-to-end paid run on real `outputs/THE_LAST_LETTER/provider_calls.json` not executed (no spend). Legacy `qc-spend.json` on older projects is **not** migrated; new Last Letter paid QC should use unified `provider_calls.json`.

---

## C. Studio browser verification

| Check | Performed? |
| --- | --- |
| Headed browser at 1280px / 1440px | **No** — Cursor IDE browser could not reach agent `127.0.0.1` (isolated webview). |
| Live review HTTP server + real routes | **Yes** — `scripts/the-last-letter-studio-browser-check.ts` |
| `GET /the-last-letter` HTML | `overflow-x: hidden`, responsive grid, `object-fit: contain`, Kavya + Arjun cards, stage panel, blockers |
| `GET /api/review-state` | `expressionsEligible: false` before G1 |
| `POST /api/decisions` | `stageSnapshot` updates; Kavya design `approved: true` after Studio POST |

**Not verified in a real browser:** horizontal scroll pixel audit, image crop at specific viewports, live cost table with invoice data.

---

## D. Paid-run preflight (no provider calls)

**Script:** `scripts/the-last-letter-paid-preflight.ts`

Checks: fixture + World Bible, Nano Banana + Gemini config, dev/ledger policy, output dir, QC checklist sample, expected op counts, cost range.

### Stage 2 cost estimate (preflight assumptions)

| Component | Low (USD) | High (USD) |
| --- | ---: | ---: |
| Nano Banana (6 designs + 8 refs + optional 2 repairs) | 0.48384000 | 0.55104000 |
| Gemini vision QC (14 reviews, ceiling quote) | 0.62552000 | 0.75062400 |
| **Combined** | **1.10936000** | **1.30166400** |

Assumptions printed in script JSON: 1K images, verified image rate card, vision `quoteVisionReview` ceiling, no preflight reserve.

**Note:** With `EROS_DEVELOPMENT_MODE=false`, preflight reported default ledger cap **11 calls / $5** — Stage 2 needs **≥20** provider calls (6+8 images + 14 QC) unless development policy is enabled.

---

## E. Tests added (cumulative)

| File | Count | Focus |
| --- | ---: | --- |
| `last-letter-pre-generation-verification.test.ts` | 10 | Workflow, gates, layout HTML strings |
| `last-letter-readiness-audit-ledger.test.ts` | 3 | Hash audit, dual-provider ledger, legacy |
| `last-letter-approval-pipeline.test.ts` | 5 | Studio vs script, partial pipeline |
| `last-letter-repair-ladder.test.ts` | 11 | Reference repair ladder through `runReferenceSheet` / seed / exhaustion |

### Reference view repair (G1 eighth view)

- Policy: `STILL_IMAGE_REPAIR_POLICY.maxAttempts = 4`; targeted patch **unsupported** (honest `unsupported_patch` row, no fourth generation).
- Pipeline advance generates each missing view **once** unless `authorizeRepair: true` on advance (repair API / Studio **Run automatic repair** / CLI `runRepairLadderForSlot`).
- Kavya `three_quarter` can enter repair from seeded ladder; production QC history for `ast_251a555c-…` was not modified in verification.

---

## Exact command for eventual paid Stage 2 run

```bash
# 1) Preflight (no spend)
node --experimental-strip-types scripts/the-last-letter-paid-preflight.ts

# 2) Enable dev ledger policy recommended for 6 designs + QC (example)
export NANO_BANANA_ALLOW_PAID=true
export EROS_DEVELOPMENT_MODE=true
export NANO_BANANA_API_KEY=...   # or GEMINI_API_KEY

# 3) Generate six face designs + vision QC (both characters)
node --experimental-strip-types scripts/the-last-letter-design-phase.ts --confirm-paid

# 4) Studio — live approvals unlock reference views (spend on approval-driven generation)
npm run eros -- review --fixture fixtures/the-last-letter/project.json --confirm-paid --port 4173
# Open http://127.0.0.1:4173/the-last-letter
```

---

## Unresolved / before first dollar

1. Set `EROS_DEVELOPMENT_MODE=true` (or raise `NANO_BANANA_MAX_CALLS` / `EROS_PROJECT_BUDGET_USD`) so Stage 2 fits ledger caps.  
2. Run headed browser locally on `/the-last-letter` after step 3 (this environment could not).  
3. Confirm `outputs/THE_LAST_LETTER/provider_calls.json` after first paid batch: every image and `vision_qc` row present, no orphan `submitted` without settle.  
4. Historical projects without `approvedSha256` remain valid; re-approval after image replace requires new Studio approve (hash-bound).

---

## What was **not** claimed

- Paid Nano Banana or Gemini HTTP calls in this pass  
- Modifications to historical Aarav/Meera/Mira ledger or approvals  
- Full pixel-perfect Studio UX at laptop/desktop widths in a headed browser  
- Props/locations/storyboards Last Letter stage actions beyond expression gate