# EROS — Still-image repair ladder implementation

**Date:** 2026-12-21  
**Policy:** `apps/production/src/qc/repair-policy.ts` (`STILL_IMAGE_REPAIR_POLICY`)

## Server-enforced ladder (single framework)

| Step | `RepairAction` / phase | Behavior in this repo |
| --- | --- | --- |
| 1 | `repeat_same_request` | Allowed only when `EROS_REPAIR_TARGETED_REGEN_ONLY=0` and `EROS_REPAIR_ALLOW_SAME_REQUEST_RETRY=1`. Default: **skipped** (`targetedRegenOnly` true). |
| 2 | `revise_prompt_or_references` | `buildTargetedRepairPrompt` + failed checklist items + Opus evidence; appended as “Targeted correction: …” on regen. |
| 3 | Reference correction | Revised prompt includes identity/reference guidance; expression/costume flows send approved sheet bytes. |
| 4 | `targeted_edit` | **Not a true region edit** — `targetedPatchSupported: false`; records `unsupported_patch` and moves to exhausted when ladder requests edit. |
| 5 | `alternative_model` | Gated on `EROS_REPAIR_ALTERNATIVE_MODEL=1` (default off). |
| 6 | Stop | `repair_exhausted` / `needs_person`; lineage parent→child recorded on assets; ladder JSON under `repair-ladders/`. |

**`maxAttempts`:** `EROS_REPAIR_MAX_ATTEMPTS` (default **4**), enforced in `controlledRepairStep` and ladder records.

## Where it runs today

| Category | Repair execution | Ladder JSON |
| --- | --- | --- |
| Character design | `runCharacterDesign` — `controlledRepairStep` loop | — |
| Reference views | `generateReferenceViewWithRepair` | Per `characterCode:view` (legacy) or `deliverableType:entity:view` |
| Expressions | `runExpressions` — same-request + revised prompt; `authorizeRepair` | Store keys extended (`repairSlotKeyForAsset`) — ladder file optional |
| Costumes | Single-shot generate today | Ladder hook ready via shared store types |
| Props / locations / scene keys | `deliverables.ts` generate + QC | Same policy constants; no separate framework |
| Storyboard / keyframes / patch | Implemented deliverables; QC via workflow reviewer | Types included in `RepairDeliverableType` |

**Honest provider note:** Nano Banana adapter only performs **full-frame** generation; “targeted edit” is documented as unsupported and does not claim pixel patching.

## Repair record contents (reference path)

Each ladder entry stores: `failedItemIds`, `failedEvidence`, `repairAction`, `providerCallId`, `visionProviderCallId`, child `assetId`, `sha256`, `qcVerdict`.

`correctionFromReport` pulls failed World Bible checklist rows, evaluation, and references for prompt revision.

## Env tuning

```bash
export EROS_REPAIR_MAX_ATTEMPTS=4
export EROS_REPAIR_TARGETED_REGEN_ONLY=1   # default
export EROS_REPAIR_ALLOW_SAME_REQUEST_RETRY=0
export EROS_REPAIR_ALTERNATIVE_MODEL=0
```

## Entry points

- `runReferenceSheet` / `runRepairLadderForSlot` — `authorizeRepair: true`
- `runCharacterDesign`, `runExpressions` — `authorizeRepair: true`
- THE BLUE HOUR pipeline script passes `authorizeRepair` on design, references, and expressions.

## Remaining gaps (explicit)

- Costume / prop / location / scene key **automatic ladder loops** mirror expressions but are not fully wired to `initRepairLadder` persistence (expressions already repair without mandatory ladder file).
- True regional edit requires a provider capability flag not present on Nano Banana 3.