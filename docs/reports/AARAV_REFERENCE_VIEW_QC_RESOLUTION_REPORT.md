# Aarav reference views — QC policy resolution report

**Date:** 2026-12-15  
**Project:** `AARAV_DEMO`  
**Paid vision QC this task:** **$0** (no new Gemini calls)  
**Prior supplemental vision (3.1 Pro, four views):** ~**$0.088**

---

## 1. Policy corrections implemented

### Body proportions (view-specific applicability)

| View | `body_proportions` | Mechanism |
| --- | --- | --- |
| Front | **Not applicable** | `checkable: false`, `mustPass: false`, reason documents head-and-shoulders framing (`reference-view-checklist.ts`). |
| Profile | **Not applicable** | Same as front. |
| Three-quarter | **Checkable** | Visible shoulder/upper-torso build only; expected text scoped to visible anatomy. |
| Back | **Checkable** | Visible structure from behind (unchanged intent). |

**Contract:** Answers remain `pass` / `fail` / `not_visible` only. Non-applicable items are excluded via checklist metadata (not a silent pass and not converted historical `not_visible`).

### `mark_side`

- Still **mandatory** when the own-right eyebrow is in frame.
- **Profile** reviewer instruction: use `not_visible` when the brow is off-frame; do not fail solely for framing.
- **`markSideEvidenceContradictory`**: flags reviewer text that claims a scar and denies visibility in the same evidence (profile supplemental row).
- **`inspectMarkSideForReferenceView`**: CPU-side notes for human review (orientation, crops, parent-design anchor). Does not auto-approve.

### Authoritative QC vs historical placeholder

| Path | Role |
| --- | --- |
| `assets/<id>/qc.json` | **Immutable placeholder** from persist-without-vision era (`semanticAvailable: false` evidence). **Not overwritten.** |
| `assets/<id>/qc-authoritative.json` | **Gate-facing** report after audited promotion. |
| `qc-promotions/qcp_*.json` | Audit trail (source supplemental run, SHA-256 of placeholder file, promoter, reason). |
| `qc-evaluations/<id>.json` | Updated on promotion (`semanticAvailable: true` when vision-backed). |

`readEffectiveQcReport()` prefers authoritative files for Studio and `qcQualifies()`.

---

## 2. Human inspection panel (no auto decisions)

**Studio route:** `/aarav/reference-qc-review` (linked from main `/aarav` page).

Shows per view:

- Full PNG and approved parent design (`ast_b7ade2f3-…`)
- **SCREEN-LEFT** / **SCREEN-RIGHT** eyebrow crops (`/assets/<id>/crops/screen-left.png`, `screen-right.png`)
- Gemini 3.1 Pro supplemental evidence and failed mandatory rows on authoritative QC
- Mark-side inspection notes and contradiction flags

**Offline bundle:** `outputs/AARAV_DEMO/reference-qc-human-review/bundle.json` plus per-asset crop PNGs (from `scripts/build-aarav-reference-human-review.ts`).

**No human decisions** are recorded by this panel. Studio approval still uses `/api/decisions` separately.

---

## 3. Promotions executed (audited, no paid QC)

Promoted via `scripts/promote-aarav-authoritative-reference-qc.ts` + `promoteSupplementalVisionQc()` with **re-assessment** under the new checklist policy.

| View | Asset | Authoritative verdict | Notes |
| --- | --- | --- | --- |
| **Back** | `ast_ff249c94-…` | **pass** | Supplemental 3.1 Pro pass retained; face-only checks correctly skipped. |
| **Front** | `ast_cfa448a7-…` | **pass** | `mark_side` pass retained; `body_proportions` no longer required (not applicable). |
| Three-quarter | `ast_a81bb496-…` | **fail** (supplemental) | **`mark_side` fail** — human review required before promotion or re-vision QC. |
| Profile | `ast_5ee95253-…` | **fail** (supplemental) | **`mark_side` fail** + contradictory Gemini evidence — human review; do not promote until resolved. |

Latest promotion IDs (example run): `qcp_ff79f3d6-…` (front), `qcp_d9d3aea5-…` (back). Earlier promotion rows remain in `qc-promotions/` for audit.

**Placeholder `qc.json`:** unchanged on all four views (still `fail` + disconnected-vision evidence).

---

## 4. Mark-side inspection summary (human-first)

| View | Gemini 3.1 Pro | Local inspection recommendation |
| --- | --- | --- |
| Front | pass (own-right / screen-left) | Consistent with parent design; no human scar dispute expected. |
| Three-quarter | fail (no scar in crops) | **human_review_required** — parent design passed `mark_side`; visual read of PNG suggests subtle scar; crops may miss subtle notch. |
| Profile | fail (contradictory: scar in crops, “not in view”) | **human_review_required** — contradiction flagged; likely orientation/`not_visible` vs `fail` issue; PNG suggests scar on visible brow. |
| Back | n/a (not checkable) | Correct. |

**No paid re-vision QC** was run in this task.

### If human review cannot resolve 3/4 or profile

| Step | Est. cost |
| --- | ---: |
| One asset, `gemini-3.1-pro-preview` | ~$0.021–0.023 |
| Authorization | `--confirm-paid-vision` + pilot cap headroom |

Regenerate images: **not authorized** in this task.

---

## 5. Authoritative status table

| View | Manifest `qcStatus` | Effective QC source | Studio approval | G1 contribution |
| --- | --- | --- | --- | --- |
| Front | **pass** | authoritative | pending | Needs human Studio approve + other views |
| Back | **pass** | authoritative | pending | Needs human Studio approve + other views |
| Three-quarter | fail | placeholder + supplemental fail on disk | pending | Blocked |
| Profile | fail | placeholder + supplemental fail on disk | pending | Blocked |

---

## 6. G1

| Requirement | Status |
| --- | --- |
| Four authoritative QC passes | **2 / 4** (front, back) |
| All mandatory checks pass | **2 / 4** |
| Studio approval on all four views | **0 / 4** |
| `g1.json` | **Absent** |
| `referenceLibraryReady` | **Blocked** (3/4 views + approvals + G1 record) |

G1 was **not** created from partial evidence.

---

## 7. Tests and typecheck

- **`npm test`:** 168 pass (includes `tests/unit/aarav-reference-view-resolution.test.ts`).
- **`npm run typecheck`:** clean.

Coverage highlights: body-proportion applicability, placeholder immutability, promotion path, contradictory mark evidence, G1 still absent without full approval.

---

## 8. Historical preservation

| Artifact | Preserved |
| --- | --- |
| Image PNGs, `prompt.txt`, SHA-256, inputs hash | Yes |
| `assets/*/qc.json` placeholders | Yes (byte-stable unless explicitly re-read for SHA in promotion audit) |
| Design QC (`qc-spend.json`, 3.5-flash history) | Yes |
| Supplemental vision JSON + raw 3.1 Pro responses | Yes |

**Not started:** expressions, costume generation, image regeneration, additional paid vision QC.

---

## 9. Recommended next steps (human-owned)

1. Open **`/aarav/reference-qc-review`** and confirm three-quarter and profile scar evidence.
2. If scar acceptable: optional **single-view** re-vision QC (~$0.022) after authorization, then promote.
3. Studio **approve** each view only after QC and visual sign-off (channel `studio`).
4. When all four pass + approved: `recordStudioG1IfReady` may write `g1.json` (server validation).