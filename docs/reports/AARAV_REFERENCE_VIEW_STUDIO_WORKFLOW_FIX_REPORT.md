# Aarav reference-view Studio workflow fix report

**Date:** 2026-12-15  
**Project:** `AARAV_DEMO`  
**Paid vision QC / Nano Banana / expression generation this task:** **none**

---

## 1. Root cause — incorrect QC display

The `/aarav` and reference review UI derived a single **QC fail** label from `asset.qcStatus` or placeholder `qc.json`, without separating:

- **QC verdict** (`pass` / `fix` / `fail`)
- **Workflow state** (`clear` / `needs_person`)
- **Supplemental vision** on assets that still have disconnected placeholder observations

Three-quarter and profile still store placeholder `qc.json` (`semanticAvailable: false`) while **Gemini 3.1 Pro supplemental** rows report mandatory `mark_side` failures. The UI either showed **QC PENDING** (vision incomplete) or plain **QC FAIL**, instead of **HUMAN VERIFICATION REQUIRED** when automated QC failed but the workflow required a person to resolve identity-mark ambiguity.

Studio cards did not combine authoritative + supplemental + pending human verification into a primary label with secondary “Automated QC: …” lines.

---

## 2. Root cause — blocked workflow progression

Progression was blocked for legitimate gate reasons, but the product made it look like a display/selection bug:

| Issue | Effect |
| --- | --- |
| Only **2/4** authoritative QC passes (front, back) | `qcQualifies()` false for three-quarter and profile |
| **Human verification** unset on mark-disputed views | `humanVerificationPendingForAsset()` blocks `referenceLibraryReady` and G1 |
| **No Studio approval** on any reference view | G1 not recorded; expressions blocked |
| Prior UI logic treated “any unapproved view” as `expressionsBlocked` without full library + G1 checks | Misleading expression gate messaging |

Selecting a recommended design or recording identity-mark evidence **does not** approve a reference sheet; **`POST /api/decisions` with `approve`** still requires authoritative QC pass (`recordReviewDecision` for `character_reference_sheet`).

---

## 3. Files changed

| Area | Files |
| --- | --- |
| Display | `src/review/studio-display.ts` — `deriveStudioAssetDisplay()`, `humanVerificationPending()` |
| Human mark review | `src/review/identity-mark-verification.ts` — outcomes, promotion on `mark_correct_own_right`, audit |
| G1 summary | `src/review/g1-eligibility.ts` — `summarizeG1Eligibility()` |
| Supplemental hint | `src/qc/promote-supplemental.ts` — `readSupplementalVisionHint()` |
| Gates | `src/workflows/gates.ts` — human verification pending in `referenceLibraryReady` / `recordStudioG1IfReady` |
| Review packet | `src/review/decisions.ts` — studio display on cards, `g1Eligibility`, `expressionsBlocked` via `referenceLibraryReady` for Aarav projects, reference-only QC pass on approve |
| Studio UI | `src/review/page.ts` — badges, mark form, G1 table, disabled approve unless `qc_pass` |
| API | `src/review/server.ts` — `GET /api/review-state`, `POST /api/identity-mark-verification`, refreshed `g1Eligibility` on decisions |
| Tests | `tests/unit/aarav-studio-workflow-display.test.ts`, `tests/integration/review-decisions.test.ts`, `tests/integration/workflow-gates.test.ts` |

---

## 4. Before / after — four reference views (server-side, after fix)

| View | Asset | Authoritative QC | Workflow | Primary Studio label (now) | Studio approval | G1 |
| --- | --- | --- | --- | --- | --- | --- |
| Front | `ast_cfa448a7-…` | pass | clear | **QC PASS** | pending | not recorded |
| Three-quarter | `ast_a81bb496-…` | fail (placeholder + supplemental `mark_side`) | needs_person | **HUMAN VERIFICATION REQUIRED** | pending | blocked |
| Back | `ast_ff249c94-…` | pass | clear | **QC PASS** | pending | not recorded |
| Profile | `ast_5ee95253-…` | fail (placeholder + supplemental) | needs_person | **HUMAN VERIFICATION REQUIRED** | pending | blocked |

Placeholder `assets/*/qc.json` files were **not** rewritten. Test pollution on `outputs/AARAV_DEMO` from an earlier test run was **reverted** (removed erroneous human promotions and restored three-quarter/profile manifest state).

---

## 5. Human-review decision flow and audit

**Route:** `/aarav/reference-qc-review` (mark panel) + main Studio `/aarav`.

**Outcomes** (`POST /api/identity-mark-verification`, channel `studio` only):

1. `mark_correct_own_right` — audited promotion reassessing `mark_side` pass; **does not** set Studio image approval.
2. `mark_wrong_or_absent` — remains **fail**, display **QC FAIL**.
3. `mark_not_verifiable` — stays **needs_person**, display **HUMAN VERIFICATION REQUIRED**.

Each record stores reviewer, timestamp, `assetId`, `sha256`, `inputsHash`, outcome, note, previous/resulting workflow and QC verdict. Append-only `identity-mark-audit.jsonl` plus per-asset `identity-mark-verifications/<assetId>.json`. Wrong-side or absent mark **never** silently becomes pass.

---

## 6. G1 eligibility (exact conditions)

`recordStudioG1IfReady` / `summarizeG1Eligibility` require **all four** views for the Studio-selected QC-pass design:

1. `qcQualifies()` — `qcStatus` pass, workflow not `needs_person`, authoritative report verdict pass, no must-pass `fail`/`not_visible`, technical answers present.
2. `!humanVerificationPendingForAsset()` — studio display not awaiting human identity verification.
3. `isStudioApproval()` — `approval.state === approved` and `channel === studio`.
4. G1 write only after the above; `g1.json` asset id set must match current view assets.

Current blockers (live `outputs`): missing Studio approvals on front/back; human verification pending on three-quarter and profile.

---

## 7. Expression-generation eligibility

`expressionsBlocked` for Aarav uses `referenceLibraryReady()`:

- Requires selected **QC-pass design** with **Studio** approval.
- All four reference views: QC pass, no pending human verification, **Studio** approval each.
- **`g1.json`** recorded and matching current view asset ids.

**Result now:** `ready: false` — `front has no Studio approval. QC pass does not approve the reference library.`  
Expression generation does **not** auto-start when G1 becomes eligible; existing user-initiated generation and ledger rules unchanged.

---

## 8. Tests and typecheck

```text
npm run typecheck  — pass
npm test           — 177 tests, 0 failures
```

Regression coverage includes human-verification display, approve refused without QC pass on reference sheets, identity verification ≠ Studio approval, G1 blocked with partial library, Meera gate test updated for reference approve requiring QC pass on fail views.

---

## 9. Paid calls / generation

No new images, no paid vision QC, no Nano Banana calls, no expression or costume generation during this fix.

---

## 10. Studio UI verification note

Server-side state and display derivation were verified programmatically on stored `outputs/AARAV_DEMO`. **End-to-end click-through** in a live Studio session (human mark POST → card refresh → approve four views → G1 → expression button) should be confirmed by an operator in the browser; this report does **not** claim the full workflow is complete in production Studio until that manual pass is done.