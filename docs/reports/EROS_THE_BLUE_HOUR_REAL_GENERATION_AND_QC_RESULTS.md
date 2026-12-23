# EROS — THE BLUE HOUR generation and QC results

**Date:** 2026-12-21  
**Fixture:** `fixtures/THE_BLUE_HOUR/project.json` (+ `examples/world-bibles/the-blue-hour/world-bible.md`)  
**Pipeline script:** `scripts/production/the-blue-hour-lookdev-pipeline.ts` (`--confirm-paid`)

## Execution status

| Item | Status |
| --- | --- |
| World Bible contract / `assertWorldBibleValid` | **Verified** (fixture generator + tests) |
| Mocked design + dynamic QC packet | **Run** (`tests/integration/the-blue-hour-mocked-lookdev.test.ts`) |
| Paid Nano Banana generation | **Not run** — environment has no `NANO_BANANA_API_KEY` / `NANO_BANANA_ALLOW_PAID=1` in this session |
| Claude / workflow vision QC on Blue Hour assets | **Not run** (no generated assets) |

**Generated image count (actual):** **0** per stage (no assets under `outputs/THE_BLUE_HOUR/assets`).

### Expected targets when paid pipeline runs

| Stage | Target count |
| --- | ---: |
| A — Character designs (3×3 chars) | 9 |
| B — Reference views (5×3) | 15 |
| C — Expressions (6×3) | 18 |
| D — Costumes (2×3) | 6 |
| E — Props | 2 |
| F — Locations | 2 |
| G — Scene keys SC001–SC004 | 4 |
| **Total stills** | **56** |

## How to run (production)

```bash
export NANO_BANANA_ALLOW_PAID=1
export NANO_BANANA_API_KEY=…
npx tsx scripts/production/the-blue-hour-lookdev-pipeline.ts --confirm-paid
```

Output manifest: `outputs/THE_BLUE_HOUR/blue-hour-pipeline-run.json` (stage log + `summarizeLookDevPackage` blockers).

## Distinguished from mocks

Only the integration test uses `MockImageProvider`. The pipeline script uses `NanoBananaClient` and `createWorkflowVisionReviewer` — real costs when env is set.

## Repairs

With `authorizeRepair: true`, design, reference views, and expressions use the shared repair policy; costumes/props/locations/scenes follow deliverable workflows (see repair ladder report for costume ladder persistence gap).