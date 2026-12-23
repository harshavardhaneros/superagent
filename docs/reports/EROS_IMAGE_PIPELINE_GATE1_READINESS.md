# Image pipeline Gate 1 readiness

**Date:** 2026-12-21

## G1 authority (unchanged)

- **Record:** `g1.json` via `recordLookDevG1IfReady` / `recordStudioG1IfReady` (human channel).  
- **Mode:** `lookDevApprovalGate: g1_only` on TLL and THE BLUE HOUR fixtures.  
- **QC pass ≠ approval:** `lookDevAssetAccepted` uses QC only; G1 lock is separate (`g1LocksDownstreamProduction`).

## THE LAST LETTER production

| Item | Status |
|------|--------|
| 25-image production re-QC | **Done** (`tll_production_full_reqc_2026-12-18_live`) |
| Scar child | **Accepted QC** (not auto-G1) |
| Profile repair | **Failed** semantic view QC |
| Human review 3q | **2 assets** pending |
| G1 auto-write | **Not performed** |

## THE BLUE HOUR

| Item | Status |
|------|--------|
| Valid fixture | **Yes** |
| Mocked design path | **Yes** (one test) |
| Full look-dev package | **No** |
| G1 | **Pending human** |

## Blockers to “G1 package complete” today

1. Run remaining Blue Hour stages (mock or paid) with repair orchestration.  
2. Reconcile TLL expression production verdicts after reference-alignment fix (optional re-assess, no auto paid Opus).  
3. Dashboard: multi-project tab for Blue Hour (not implemented).  
4. Profile repair strategy for Kavya (human decision).

## Verification commands

```bash
npx tsx --test tests/unit/world-bible-qc-context.test.ts
npx tsx --test tests/unit/record-independent-qc-references.test.ts
npx tsx --test tests/integration/the-blue-hour-mocked-lookdev.test.ts
npx tsx scripts/fixtures/generate-the-blue-hour-fixture.ts
curl -sS http://127.0.0.1:4210/api/data | head -c 200   # TLL dashboard (when running)
```