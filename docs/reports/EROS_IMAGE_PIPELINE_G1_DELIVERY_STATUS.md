# EROS — Image pipeline G1 delivery status

**Date:** 2026-12-21  
**Dashboard:** port **4210** (`scripts/dev/start-tll-v2-reqc-dashboard.ts`) — TLL Opus re-QC + THE BLUE HOUR summary section

## THE LAST LETTER (production)

| Item | Status |
| --- | --- |
| 25 production Opus live JSONs | Preserved unchanged |
| Reference bug reassessment | **5** expression false fails → effective **pass** via `effective-qc-corrections.json` |
| Adjudications / scar child / profile repair child | Preserved per prior production policy |
| Effective pass rate (excl. human-review slots) | **18** QC-pass effective after corrections (13 original Opus pass + 5 corrected); **7** genuine fails remain |
| G1 human package | **Not auto-written** — `lookDevApprovalGate` / studio channel unchanged; dashboard shows effective verdicts |
| QC spend records | Preserved (`cost-accounting.json` in production batch) |

**Blockers for TLL G1:** unresolved genuine fails, uncertain Kavya 3q human review, profile repair child, per prior reports.

## THE BLUE HOUR

| Item | Status |
| --- | --- |
| Fixture + dynamic QC plumbing | Ready |
| Paid generation + QC | **Blocked** on API credentials in this environment |
| G1 readiness (`summarizeLookDevPackage`) | **Incomplete** — zero assets |
| Auto human G1 | **Disabled** (`g1_only` — package only when complete) |

## Automation before G1

- Generate → technical QC → semantic QC → repair within `EROS_REPAIR_MAX_ATTEMPTS` → re-QC: implemented on design, reference views, expressions; partial on later deliverables.
- No human approval required **before** attempting G1 for Blue Hour (`g1_only`), but **human G1 lock** still required at gate.

## Costs (this session)

- TLL reassessment: **$0** (deterministic re-assess only).
- Blue Hour: **$0** (not executed).

## Commands

```bash
npx tsx scripts/production/tll-qc-reference-reassess.ts
npx tsx scripts/dev/start-tll-v2-reqc-dashboard.ts --port 4210
# When creds available:
npx tsx scripts/production/the-blue-hour-lookdev-pipeline.ts --confirm-paid
```

## Remaining blockers

1. Run Blue Hour paid pipeline where Nano Banana + vision API keys are configured.
2. Optional: persist repair ladders for costumes and environment deliverables on every failed slot.
3. TLL: human G1 packaging after studio review of residual fails and uncertain marks.