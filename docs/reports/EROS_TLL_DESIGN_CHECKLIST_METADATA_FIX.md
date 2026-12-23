# Design checklist metadata fix

## Problem

Full-25 live JSON stored `character_design_opus_reqc_v1` while runtime semantic checklist was `character_design_v2_simple` (items `character_traits_and_marks`, `character_design_consistency`).

## Fix

1. **`resolveTaskQcMetadata`** — design assets already resolve to `character_design_v2_simple` (no `full_25_opus_reqc` profile alias for version id).
2. **`tll-full-25-opus-reqc-execute.ts`** — live enrichment now uses `resolveTaskQcMetadata(asset.deliverableType).checklistVersion` instead of dry-manifest label copy (historical batch files **unchanged**).
3. **Post-repair smoke** — Opus submission persisted `character_design_v2_simple`.

## Regression tests

`tests/unit/design-checklist-version-metadata.test.ts` (2 cases).

## Historical records

All 25 original Opus JSON files and audit annotations **preserved**. No rewrite of `character_design_opus_reqc_v1` on the prep/live batch.