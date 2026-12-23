# The Last Letter — Approval-Driven Pipeline Report

**Project:** `THE_LAST_LETTER`  
**Fixture:** `fixtures/the-last-letter/project.json`  
**Date:** 2026-12-16  

## Summary

Server-side gates now treat **Studio channel approval** (`approval.channel === "studio"`) plus **authoritative QC pass** as the only way to select a canonical parent design, complete per-character reference gates, and record project **G1**. The Last Letter diverges from Meera/Aarav after reference views: expressions stay **blocked until project G1**, and expression batches require an explicit Studio **stage action** (`/api/stage-action` → `generate_expressions`), not automatic enqueue on G1 alone.

Studio layout uses a **1200px max-width** page, **CSS grid** concept cards (`minmax(260px, 1fr)`), and **bounded image height** (`max-height: min(52vh, 420px)`, `object-fit: contain`) so images do not force horizontal scrolling.

---

## Current vs required stage transitions

| Stage | Required behavior | Implementation |
| --- | --- | --- |
| Character designs (×3 per character) | Generate, QC, show in Studio; no auto-select | Existing `runCharacterDesign`; Last Letter design cards grouped by character in `reviewPacket` |
| Design approval | Studio only; unlock reference views for that character | `selectedDesign()` requires `isStudioApproval` + `qcQualifies`; `advancePipeline` → `runReferenceSheet` on `/api/decisions` when `live` + `onApproved` |
| Reference views (×4) | Parent = approved design image ref; independent QC | Unchanged `runReferenceSheet`; gate uses `referenceViewGateQualifies` |
| Per-character reference gate | All four views QC-pass + Studio approved | `characterReferenceGateComplete()` |
| Project G1 | Both characters’ reference gates (8 assets) | `recordLastLetterG1IfReady()` via `recordStudioG1IfReady()` on Studio approve |
| Expressions | After G1; explicit Studio action | `advancePipeline(..., { autoStartExpressions: true })` from `/api/stage-action` only |
| Costumes / props / locations / storyboards | Existing advance chain after expressions | Unchanged `advancePipeline` tail; not Last-Letter-special-cased beyond G1 hold |

---

## Server-side state machine

Lifecycle labels exposed in Studio via `summarizeProjectStages()` (`src/workflows/stage-progress.ts`):

`blocked → eligible → in_progress → needs_studio_approval → approved → next_stage_eligible`

Important separations (unchanged globally, enforced for Last Letter):

- QC `pass` ≠ human approval  
- `needs_person` ≠ Studio approval  
- Script channel (`recordReviewDecision` default) ≠ Studio (`/api/decisions` upgrades to `channel: "studio"`)

---

## Studio approval event handling

1. `POST /api/decisions` → `recordReviewDecision` → `setApproval(..., channel: "studio")`  
2. `recordStudioG1IfReady` when reference views qualify  
3. If `live` and `onApproved`: `advancePipeline(deps, fixture, entityCode)`  
4. Response includes `stageSnapshot` for UI refresh without restart  

CLI review server wires `onStageAction` to `advancePipeline(..., { autoStartExpressions: true })` for expression generation.

---

## Job enqueueing and idempotency

- Missing reference views: single `runReferenceSheet` batch per approval-driven advance  
- Duplicate approvals: `ReviewRefusal` on re-approve (existing)  
- Last Letter: no expression jobs until G1 + explicit stage action  

---

## Asset lineage and hash invalidation

Unchanged global behavior: stale lineage breaks `qcQualifies` / `selectedDesign`; dependent assets invalidate on upstream hash change.

---

## Real generation and QC

**Not executed in this pass** (awaiting operator `--confirm-paid` for six design options + live Gemini QC). Development ledger policy remains via `EROS_DEVELOPMENT_MODE` for `THE_LAST_LETTER` in `src/config.ts`.

---

## Cost breakdown

No new paid calls in this implementation pass. Per-stage costs continue to surface through existing `readImageCosts` on the review page when ledger entries exist.

---

## Integration tests

`tests/integration/last-letter-approval-pipeline.test.ts`:

1. Script approval does not unlock reference views  
2. Kavya Studio design approval generates four Kavya reference views only (Arjun independent)  
3. Kavya reference gate complete without project G1 → `waiting_for_project_g1`  
4. `runReferenceSheet` blocked without Studio-approved parent  

Meera gating tests in `tests/integration/workflow-gates.test.ts` remain the reference for full G1 → expression flow.

**Run:** `npm test` (200 tests), `npm run typecheck` — passing as of this report.

---

## Remaining blockers

| Item | Status |
| --- | --- |
| Paid Stage 2 batch (6 designs + vision QC) | Needs operator approval |
| Broader integration coverage (items 3–15 in spec §12) | Partial; extend `last-letter-approval-pipeline.test.ts` for G1 dual-character, hash invalidation, ledger assertions |
| Stages 5–8 dedicated Studio stage actions | Expressions only; props/locations/storyboards follow generic advance when invoked |
| Full QC pass on mock-generated Last Letter designs in CI | Tests use synthetic `passQc` assets; live semantic path still project-specific |

---

## Acceptance criterion

**Met in code path:** A genuine Studio approval persists `channel: "studio"`, satisfies `selectedDesign`, and `advancePipeline` can run `runReferenceSheet` using the approved asset ID as identity reference—without manual JSON/DB edits. **Pending:** live validation after paid design generation and human selection in Studio at `/the-last-letter`.