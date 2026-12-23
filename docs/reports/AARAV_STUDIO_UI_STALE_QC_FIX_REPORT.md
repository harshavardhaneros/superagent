# Aarav Studio UI stale QC display — diagnosis and fix

**Date:** 2026-12-15

---

## 1. Root cause

**Primary:** The review server on port **4173** was a long-running Node process (PID **2262449**, started ~11:14 UTC) that loaded `src/review/page.ts` and `src/review/decisions.ts` **once at startup**. The two-state Aarav implementation existed on disk and passed tests, but the live server never reloaded modules, so HTML still used the **pre-change** template:

- No `Studio QC display` field
- Reference badges: `<p class="qc qc-fail">QC fail</p>` from raw `asset.qcStatus`
- Raw `needs_person` in the Workflow row
- Generic observation: “No separate identity observation is recorded…”

**Secondary (hardening):** Unified **`aaravReferencePresentation()`** for main page and `/aarav/reference-qc-review`; user-facing workflow labels; supplemental vision in observation text.

`/aarav` did **not** bypass derivation after restart — it uses `reviewPacket()` → `referenceViewCard()` → `aaravReferencePresentation()`. The bug was **stale process**, not a missing code path in the current tree.

---

## 2. Port 4173 process

| | Before | After restart |
| --- | --- | --- |
| PID | 2262449 (parent npm 2262437) | **2307278** (+ child node) |
| Command | `npm run eros review --port 4173 --live --confirm-paid --ledger-project FIRST_LIGHT_DEMO` | Same |
| CWD | `/devwork/harsha/super_agent` | Same |
| Data | `FileAssetStore(config.outputRoot)` → `outputs/` (incl. `AARAV_DEMO`) | Unchanged |
| Build | No separate bundle; **TS executed at process start** | Fresh load of current source |

---

## 3. API / HTML before vs after (reference views)

**Before (curl on old process):** three-quarter card had `qc-fail`, “QC fail”, `needs_person`, no `Studio QC display`.

**After (curl + browser on new process):**

| View | Primary badge | Review state | Audit line |
| --- | --- | --- | --- |
| Front | QC PASS | clear | stored pass / clear |
| Three-quarter | **NEEDS HUMAN REVIEW** | NEEDS HUMAN REVIEW | stored fail / needs_person |
| Back | QC PASS | clear | stored pass / clear |
| Profile | **NEEDS HUMAN REVIEW** | NEEDS HUMAN REVIEW | stored fail / needs_person |

Secondary: `Automated QC: FAIL` in note; checklist unchanged; supplemental evidence in observation when present.

---

## 4. Files changed (this fix)

- `src/review/aarav-reference-display.ts` — `aaravReferencePresentation()`, observation + workflow labels
- `src/review/decisions.ts` — canonical presentation on reference cards
- `src/review/page.ts` — review state / audit rows; Aarav expressions banner
- `src/review/reference-view-human-panel.ts` — same labels on inspection page
- `tests/unit/aarav-review-page-render.test.ts` — regression: no `qc-fail` on reference cards

---

## 5. Verification

- **Browser:** `http://127.0.0.1:4173/aarav` — reference section shows QC PASS / NEEDS HUMAN REVIEW (accessibility snapshot confirmed).
- **`/aarav/reference-qc-review`:** matching primary labels.
- **Tests:** `npm run typecheck` pass; **179** tests pass.

---

## 6. Constraints

No paid calls, image generation, or Studio approvals were performed during this fix.

---

## 7. Operator note

After pulling further Studio/review changes, **restart** the review server (`npm run eros -- review …`) so port 4173 picks up updated TypeScript.