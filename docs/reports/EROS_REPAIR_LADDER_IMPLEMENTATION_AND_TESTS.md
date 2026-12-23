# Repair ladder — implementation and tests

## Current implementation (`apps/production/src`)

| Component | Role |
|-----------|------|
| `qc/repair-policy.ts` | `maxAttempts: 3`, `targetedRegenOnly`, `targetedPatchSupported: false` |
| `qc/repair-ladder.ts` | `nextRepairPlan`, `ladderPhaseAfterQc`, `correctionFromReport` |
| `qc/repair.ts` | `nextRepairStep` → `revise_prompt_or_references` when targeted-only |
| `qc/repair-prompt.ts` | `buildTargetedRepairPrompt` from QC failure text |
| `qc/repair-ladder-store.ts` | Per-slot persistence under `repair-ladders/` |
| `workflows/run.ts` | `generateReferenceViewWithRepair`, `runRepairLadderForSlot` |

## Ladder vs product spec

| Spec step | Status |
|-----------|--------|
| 1 Same-request retry | **Disabled** by `targetedRegenOnly: true` |
| 2 Prompt/reference revise | **Implemented** |
| 3 Targeted correction | **Full-frame regen only** (honest; no region edit) |
| 4 Alternate model | **Policy hook only** — not auto-routed in TLL |
| 5 Stop + G1 exception | **Implemented** (`repair_exhausted`, `needs_person`) |

Attempt cap verified: **3** total generations per slot (initial + 2 repairs).

## Tests

- Existing workflow/repair tests under `tests/unit/` and `tests/integration/tll-frame-patch-integration.test.ts`  
- TLL production profile repair recorded in `production-executions/.../kavya-profile-repair-result.json` (one attempt, Opus view fail)

## Gaps

- Repair ladder store scoped primarily to **reference sheet slots**; expressions/costumes need broader orchestration for full look-dev automation.  
- No automated second profile attempt for TLL (by policy).