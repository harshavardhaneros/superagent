# PRJ_1147_CALL — Gate 1 delivery status

**Date:** 2026-12-21  
**Dashboard:** port **4210** (TLL + PRJ_1147_CALL + Blue Hour sections)

## Hand-off validation

- **JSON contract:** PASS (`WorldHandoff`)
- **HTML ↔ JSON:** PASS (structural cross-check)
- **Deliverable manifest:** `docs/reports/PRJ_1147_CALL_IMAGE_DELIVERABLE_MANIFEST.md` (**88** rows)

## Deliverable counts (manifest)

| Stage | Count |
| --- | ---: |
| A — Character design (canonical slot per on-screen char) | 8 |
| B — Reference views (4 views × 8 chars) | 32 |
| C — Costumes (looks) | 9 |
| D — Props | 19 |
| E — Locations | 8 |
| F — Scene keys | 12 |
| **Expressions** | **0** (not in hand-off brief) |

**If using 3 design candidates per character before ranking:** up to **24** design images, then **8** canonical identities.

## Execution

| Item | Status |
| --- | --- |
| Paid Nano Banana generation | **Not run** (no API key / `NANO_BANANA_ALLOW_PAID` in this environment) |
| Generated assets in `outputs/PRJ_1147_CALL` | **0** |
| G1 auto-approval | **Disabled** (`g1_only`) |
| 161 inferred choices preserved | **Yes** (on hand-off JSON + `worldHandoffBinding`) |

## G1 readiness

**Not ready** — complete look-dev QC package required before human G1. `summarizeLookDevPackage` will block until designs, views, costumes, props, locations, and scene keys reach QC-pass coverage.

## Run production

```bash
npx tsx scripts/production/prj-1147-validate-handoff-and-manifest.ts --write-fixture
export NANO_BANANA_ALLOW_PAID=1 NANO_BANANA_API_KEY=…
npx tsx scripts/production/prj-1147-lookdev-pipeline.ts --confirm-paid
```