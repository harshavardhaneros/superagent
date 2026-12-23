# The Last Letter — Human Acceptance of Non-Hard QC Failures

**Date:** 2026-12-16  
**Paid provider calls:** none (implementation + verification only)

---

## 1. Investigation — current approval rejection

### Failed asset (visible Studio issue)

| Field | Value |
| --- | --- |
| Asset ID | `ast_251a555c-db75-4bf3-92ce-c37c45712663` |
| SHA-256 | `68cca2346b7e577706c051c1ec859607cb0670633e59515e25d5dd48d0bf4939` |
| Character / view | Kavya Raman — `three_quarter` |
| QC evaluation (`packetId`) | `961e4f592c4696e3d038ac96b4a1aa963508935be8cf4e9db068343f128adcaf` |
| Reviewer | `qc-reviewer` |
| Authoritative verdict | `fail` (stored `qc.json`, unchanged) |
| Sole failing mandatory item | `no_watermark` — **technical**, `mustPass: true` |
| Evidence | "A high-contrast mark was measured in a corner." |
| Other mandatory items | All pass (identity, mark_side, age, aspect, readability, etc.) |

### Why `/api/decisions` refused approval

`recordReviewDecision` required `qcQualifies()` for non-Aarav reference sheets (`src/review/decisions.ts`). With `verdict: fail` and `no_watermark: fail`, approval correctly returned:

> `ast_251a555c-… is not authoritative QC pass. Approve only after QC pass and any required human identity verification.`

That matched gates but **did not distinguish** hard technical blockers from acceptable creative deviations (reference `acceptsCreativeFailures()` pattern in v2multi).

### Watermark finding — real logo or false positive?

- **Classifier:** deterministic corner luminance variance (`cornerWatermark` in `src/qc/pixels.ts`), not vision.
- **This asset:** only the **bottom-left** corner patch exceeded the threshold (std ≈ 31.1, mean ≈ 112.7). Other Kavya views on the same parent design show BL std ≈ 19 with **pass**.
- **Interpretation:** likely **measurement false positive** from hair/shadow/contrast in the three-quarter framing — **not** reclassified automatically. It is still treated as a **hard technical failure** until a new authoritative QC evaluation records pass (promotion path preserves original `qc.json`).

**Creative acceptance cannot bypass this item** (technical + mandatory).

---

## 2. Implemented acceptance paths

### Path A — QC passed (unchanged)

- All mandatory checks pass → **Approve this image** → Studio approval with `decisionKind: qc_pass`, hash-bound `approvedSha256`, `channel: studio`.

### Path B — Human acceptance of creative deviation (new)

- **Eligible** when QC failed only on **non-hard** items (composition / continuity / lighting `mustPass` failures — not technical or identity).
- Studio: **Accept with acknowledged deviations** — must check every listed item + reason ≥ 8 chars.
- Persisted under `outputs/THE_LAST_LETTER/creative-acceptances/<assetId>.json` with evaluation id, item ids, actor, timestamp, reason.
- QC verdict and failed rows in `qc.json` **unchanged**.
- Approval stores `decisionKind: accepted_with_deviation`, `acceptedItemIds`, `qcEvaluationId`.

### Hard failures (non-overridable)

Technical + identity mandatory failures, mandatory `not_visible`, unreadable image, watermark/text technical fails, etc. Studio shows **Hard blocker**; approve and creative acceptance disabled.

### False-positive correction

- `promoteAuthoritativeQc` + optional `reassessDeterministicAuthoritativeQc` (CPU-only) writes `qc-authoritative.json` and promotion record; **placeholder `qc.json` preserved**.

---

## 3. Studio & server changes

| Area | Change |
| --- | --- |
| Classification | `src/qc/view-qualification.ts` |
| Creative acceptance | `src/review/creative-acceptance.ts`, `POST /api/creative-acceptance` |
| Gates / G1 | `referenceViewGateQualifies` for Last Letter uses QC pass **or** valid creative acceptance + Studio approval |
| UI | Hard-block copy, failed-item list, creative acceptance form, disabled approve when blocked |
| Schema | `approval.decisionKind`, `acceptedItemIds`, `qcEvaluationId` |

---

## 4. G1 behaviour

- All **eight** reference views need Studio approval via Path A and/or eligible Path B.
- Seven existing Studio approvals (QC-pass path) **unchanged** and remain valid.
- Kavya `three_quarter` remains **out of G1** until hard blocker cleared or new authoritative QC pass + normal approval.

---

## 5. Tests

`tests/integration/last-letter-creative-acceptance.test.ts` — 15 cases covering the requested matrix.

**Full suite:** `239/239` pass (`npm test`) — includes repair ladder integration tests.

---

## 6. End-to-end verification (production tree, no writes)

After server restart with this code:

- `referenceViewStudioQualification` → `blocked_hard_failure` for `ast_251a555c-…`.
- `POST /api/decisions` approve → `409` with same refusal message (QC record untouched).
- Studio HTML shows **Hard blocker** for `no_watermark` on Kavya three-quarter card; creative acceptance not offered.

**Next step for this view:** run deterministic/vision QC re-evaluation or regenerate the view — not creative acceptance.

---

## 7. Automatic QC repair ladder (2026-12-16)

### What already existed

- `src/qc/repair.ts` — `nextRepairStep` / `controlledRepairStep` (same request → revised prompt → targeted edit → `needs_person`; no retry on `responseLost`).
- Character **design** and **expression** runners already called the ladder when `authorizeRepair` was set.
- **Reference sheets did not** — `runReferenceSheet` generated once per view (`maxAttempts` effectively 1).

### What was added

| Piece | Role |
| --- | --- |
| `src/qc/repair-policy.ts` | Central cap: **4** attempts, Nano Banana 3 only, `targetedPatchSupported: false` |
| `src/qc/repair-ladder-store.ts` | Per-slot history under `outputs/.../repair-ladders/<CHAR>_<view>.json` |
| `src/qc/repair-ladder.ts` | Definitive QC failure gate, `nextRepairPlan`, phases, unsupported-patch record |
| `src/qc/seed-repair-ladder.ts` | Seed ladder from existing failed asset **without rewriting `qc.json`** |
| `generateReferenceViewWithRepair` in `src/workflows/run.ts` | Full loop: generate → technical + vision QC → repair plan → re-QC on new asset/version |
| `runRepairLadderForSlot` | Resume ladder (does not reset counters) |
| `POST /api/repair-ladder` + Studio card | Status line, history, **Run automatic repair** (live + `authorizeRepair`) |
| `advance.ts` | Uses policy max attempts; **does not** auto-repair on design approval unless `authorizeRepair: true` (avoids surprise multi-spend on unresolved semantic QC) |

### Attempt semantics (still image)

1. **Initial** generation + QC  
2. **Same request** once (same prompt/inputs)  
3. **Revised prompt** from failed checklist evidence  
4. **Targeted patch** — **unsupported** for Nano Banana 3; ladder records `unsupported_patch` and stops (**3** paid generations max before escalation, not a fake fourth call)

Escalation: `repair_exhausted` → latest asset `workflowState: needs_person` → Studio human review (approve only after that asset passes QC on its own evaluation).

### Re-QC and history

- Each attempt is a **new** asset with its own SHA-256 and QC packet; prior failures kept for audit.
- Missing / placeholder semantic QC is **not** treated as a definitive failure (`definitiveQcFailure` → `needs_person`, no repair spend).
- `inFlight` blocks concurrent repair jobs for the same slot.

### Kavya `three_quarter` (`ast_251a555c-…`)

- Original `qc.json` and QC evaluation **unchanged**.
- Loading the Studio card seeds `repair-ladders/CHAR_KAVYA_three_quarter.json` with attempt 1 / `no_watermark` fail.
- Automatic repair requires **live** Studio/CLI with `authorizeRepair` (button or `runRepairLadderForSlot`) — **not** run during this implementation (no paid calls).

### Provider ledger

- Mock generation skips `ProviderCallBook`; paid path uses `workflowStep`: `character_reference_sheet`, `image_repair_same_request`, `image_repair_revised_prompt`, `image_repair_targeted_patch`, plus `vision_qc` per assessment (`attemptNo` on context).
- No duplicate repair reservation logic was added beyond existing ledger idempotency keys.

### Tests

`tests/integration/last-letter-repair-ladder.test.ts` — server workflow from `runReferenceSheet` / `runRepairLadderForSlot` (pass path, watermark chain, exhaustion + unsupported patch, semantic missing, `responseLost`, inFlight guard, seed without QC overwrite, hard watermark vs creative acceptance, advance isolation).

**Full suite:** `239/239` pass (`npm test`).

### Remaining gaps

- Not all 20 spec cases are separate named tests (e.g. stale-hash approval binding, ledger mock-with-book E2E, human `revision_requested` resume) — behaviour is partially covered elsewhere (`last-letter-readiness-audit-ledger`, `review/decisions`).
- Headed Studio verification of repair UI copy on production `outputs/THE_LAST_LETTER` was not re-run in this pass.