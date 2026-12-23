# Kavya profile repair — preparation (not executed)

**Asset:** `ast_a1a06b05-368c-438f-908b-bff47b473f31`  
**Packet:** `outputs/THE_LAST_LETTER/repair-campaigns/tll_repair_campaign_2026-12-18_audit/kavya-profile-repair-prep.json`

## Status

`prepared_not_executed` · `awaitingAuthorization: true`  
**Prerequisite:** scar smoke succeeded (`repair_qc_passed` on `ast_f4a114d0…`).

## Issue

`requested_view_match` fail — profile slot but three-quarter head yaw (both eyes visible).

## Expected post-repair QC

- Checklist: `reference_view_v2_simple`
- Items: `requested_view_match`, `character_identity`

## Repair prompt (summary)

Adjust head to true profile per approved profile reference; preserve identity, marks, hair, skin, clothing; do not only redirect eyes.

## Workflow note

Same as scar: **no region mask** — full-frame targeted regeneration via `runCharacterRevision` or slot repair ladder; orientation change feasibility should be validated by human before second paid call.

## Cost

Not estimated (provider quote not run for this prep).