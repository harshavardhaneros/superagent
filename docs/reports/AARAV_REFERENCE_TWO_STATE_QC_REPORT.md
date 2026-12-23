# Aarav reference-view two-state QC simplification report

**Date:** 2026-12-15  
**Paid generation / vision QC this task:** none

---

## 1. Automated identity/visual issues → `NEEDS HUMAN REVIEW`

For `AARAV_DEMO` reference sheets only, these no longer surface as final **QC FAIL** or block Studio approval by themselves:

- `mark_side` **fail** or **not_visible** (placeholder or supplemental 3.1 Pro)
- Contradictory Gemini mark evidence
- Overall automated **fail** with `needs_person` workflow
- Incomplete placeholder vision when supplemental exists
- Any non-technical `mustPass` visual item failing while technical checks pass

Underlying `qc.json`, supplemental raw JSON, promotions, and audit files are **unchanged**.

---

## 2. Hard technical failures → **REPAIR REQUIRED**

Still blocking Studio approval (via `technicalQualifies()`):

- `image_readable`, `aspect_ratio`, `not_blank`, `no_unwanted_text`, `no_watermark` any **fail**
- Missing or corrupt QC report for technical rows
- Stale lineage

These are not overridable by human approve.

---

## 3. How Studio approval resolves review status

- **`POST /api/decisions`** with `approve` and `channel: studio` is authoritative for visual acceptance on Aarav reference views.
- Requires **technical pass** only (not full `qcQualifies`).
- Records reviewer, timestamp, note in existing review audit; sets workflow **`clear`** on approve.
- Card display after approve: **QC PASS** with “Studio accepted this reference view.”
- **`reject`** keeps the view out of G1.
- Optional **`POST /api/identity-mark-verification`** remains for audit but **does not** gate approval or G1 on Aarav views.

Meera/Mira reference gates still use full `qcQualifies()` and identity verification pending where applicable.

---

## 4. Current four Aarav reference views (live `outputs`)

| View | Primary label | Studio approval |
| --- | --- | --- |
| Front | QC PASS | pending |
| Back | QC PASS | pending |
| Three-quarter | NEEDS HUMAN REVIEW | pending |
| Profile | NEEDS HUMAN REVIEW | pending |

---

## 5. G1 after all four approvals

**Now:** not eligible (`canRecordG1: false`) — missing Studio approvals on all four.

**After** genuine Studio approve on each view (technical pass + reviewer note):

- `recordStudioG1IfReady()` writes `g1.json`
- Covered by unit test on isolated copy; **not** executed on live `outputs` (no fabricated approvals).

---

## 6. Expression generation

- **Before G1:** blocked (`referenceLibraryReady().ready === false`)
- **After G1:** eligible; generation does **not** auto-start (ledger / user initiation unchanged)

---

## 7. Tests and typecheck

```text
npm run typecheck — pass
npm test — 178 tests, 0 failures
```

---

## 8. Files touched

| File | Change |
| --- | --- |
| `src/review/aarav-reference-display.ts` | Two-state (+ repair) display for Aarav reference views |
| `src/workflows/gates.ts` | `technicalQualifies`, `referenceViewGateQualifies`, Aarav-aware `referenceLibraryReady` / G1 |
| `src/review/decisions.ts` | Aarav cards + approve gate |
| `src/review/g1-eligibility.ts` | Aarav gate summary |
| `src/review/server.ts` | Clear workflow on Aarav reference approve |
| `src/review/identity-mark-verification.ts` | No gate blocking for Aarav reference assets |
| `src/review/page.ts` | Approve enabled for NEEDS HUMAN REVIEW |
| `tests/unit/aarav-studio-workflow-display.test.ts` | Regression suite |

---

## 9. Browser verification

Server-side labels and gate logic were verified programmatically on stored state. **Confirm in Studio:** approve three-quarter and profile → approve front/back → G1 lock → expression stage enabled (manual start only). This report does not claim that browser pass is complete.