# PRJ_1147_CALL — Repair and re-QC results

**Date:** 2026-12-21

## Status

No PRJ_1147_CALL images have been generated; **no repair ladder entries** or post-repair QC yet.

## Ready configuration

- Pipeline passes `authorizeRepair: true` on character design and reference sheets.
- `STILL_IMAGE_REPAIR_POLICY` (max 4 attempts, full-frame regen; no fake targeted edit).
- Costumes / props / locations / scene keys use existing deliverable workflows (costume single-shot today; expressions not invoked).

## On first paid run

Failed checklist items + Claude evidence flow through `correctionFromReport` / `buildTargetedRepairPrompt`; each repair records parent→child lineage and re-runs technical + semantic QC within attempt limits.