# PRJ_1147_CALL — Dynamic QC results

**Date:** 2026-12-21

## Status

| Mode | Result |
| --- | --- |
| Contract + fixture + manifest dry-run | **Complete** |
| Mocked provider QC | **Not run** (no new mocked suite this pass) |
| Live Claude / workflow vision QC on PRJ_1147 assets | **Not run** — zero generated assets |

## QC plumbing (reused)

- `worldBibleQcContext()` — stage-specific requirements; now includes hand-off G1 warning when `worldHandoffBinding` is set.
- MCP `world_bible_qc` via `getQcPacketForAsset` — unchanged; no parallel framework.
- Per-category expectations: design, reference view, costume, prop, location, scene key (expressions **excluded** for this project).

## Expected evaluation focus (from hand-off)

- **ANANYA / ANANYA_YOUNG:** separate identities; no present look on flashback scenes.
- **VOICE / YOUNG_RAHUL:** writer-decided non-resemblance to Rohan for adult Rahul; young Rahul distinct from Rohan in frame.
- **Costumes:** nine look codes including soaked `ANANYA_YOUNG_OUTFIT_01` vs dry `ANANYA_YOUNG_LOOK_01`.
- **Locations:** floor-plan features and era-specific lighting rows from hand-off.
- **Scene keys:** cast `look_code` from frozen `scenes[]` (12 rows).

## When generation runs

Use `createWorkflowVisionReviewer` via `scripts/production/prj-1147-lookdev-pipeline.ts --confirm-paid` with `NANO_BANANA_ALLOW_PAID` and API key.