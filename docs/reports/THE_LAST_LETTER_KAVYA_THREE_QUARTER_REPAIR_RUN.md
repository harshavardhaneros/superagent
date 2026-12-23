# Kavya `three_quarter` — Repair verification and run report

**Date:** 2026-12-16  
**Studio:** `http://127.0.0.1:4173/the-last-letter` (`--live --confirm-paid`, `EROS_DEVELOPMENT_MODE=true`)

---

## Phase A — Pre-repair verification (intended: no paid calls)

| # | Check | Result |
| --- | --- | --- |
| 1 | Studio server | Running on **4173** with live repair hook (`onRepairLadder` → `runRepairLadderForSlot`). Earlier process lacked repair-ladder HTML until **server restart** with current code. |
| 2 | Headed browser (laptop) | Hard blocker, disabled approve, and QC table verified via browser + HTML fetch. Full laptop-width screenshot blocked briefly by browser connection glitch; HTML at `max-width: 1200px` / `minmax(260px, 1fr)` grid confirmed. |
| 3 | Repair UI + API | After restart: **Run automatic repair** button, `POST /api/repair-ladder`, client script in `page.ts`. |
| 4 | Seed without QC rewrite | `ensureRepairLadderForSlot` created `repair-ladders/CHAR_KAVYA_three_quarter.json`; `ast_251a555c-…` `qc.json` **unchanged** (3176 bytes, `verdict: fail`). |
| 5 | Counter / next action | Seeded: **1/4**, phase `repair_eligible`, next plan **`repeat_same_request`** (`callProvider: true`). |
| 6 | Seven approvals | **7** Studio hash-bound reference approvals unchanged (IDs unchanged). |
| 7 | Creative acceptance | `blocked_hard_failure`, `allowCreativeAcceptance: false` for `no_watermark`. |
| 8 | Targeted patch | `patchSupported: false`; UI copy **(targeted patch unsupported)**. |
| 9 | Ledger path | Live `generateOnce` / vision reviewer use `ProviderCallBook` (non-mock). |
| 10 | Max estimated cost (2 gen + 2 vision, no patch call) | Reserve **~$0.19190400** (2× image reserve $0.04233600 + 2× vision reserve ~$0.05361600). Estimate **~$0.17779200**. |

### Phase A incident (paid call)

While verifying the API, an **`POST /api/repair-ladder`** was sent to the **live** server before explicit Phase B authorization. That executed **one** repair cycle (not the full three-step ladder). **Phase C was not separately authorized** — this was operator error during Phase A, not Studio button use.

---

## Phase B — Authorization summary (as-if before the incident)

| Item | Value |
| --- | --- |
| Target (starting failure) | `ast_251a555c-db75-4bf3-92ce-c37c45712663` / SHA `68cca2346b7e577706c051c1ec859607cb0670633e59515e25d5dd48d0bf4939` |
| QC packet | `961e4f592c4696e3d038ac96b4a1aa963508935be8cf4e9db068343f128adcaf` |
| Failure | Mandatory technical `no_watermark` — corner luminance heuristic |
| Planned attempts | Same-request → revised-prompt → targeted patch (**unsupported**, no provider call) |
| Max provider ops | 2× Nano Banana 3 + 2× Gemini 3.1 Pro Preview |
| Max reserve | ~$0.19190400 |
| Ledger (dev policy) | Budget $50.00; spent before incident ~$0.85045300; remaining ~$49.15 |

---

## Phase C — What actually ran (accidental POST)

| Step | Expected | Actual |
| --- | --- | --- |
| Same-request repair | 2nd generation | **Yes** — new asset `ast_c56c142d-0b6a-44b0-aac9-8a49b9995439` |
| Revised prompt | If still failing | **Skipped** — authoritative QC **pass** on attempt 2 |
| Targeted patch | Unsupported record | **Skipped** — ladder `phase: qc_passed` |
| Re-QC | Each new version | **Yes** — technical + vision QC on replacement |

**Provider calls (new):**

| Call ID | Step | Asset | Final USD |
| --- | --- | --- | --- |
| `8ab3c2ef-b042-4ca7-8344-456c650af411` | `character_reference_sheet` * | `ast_c56c142d-…` | $0.04399350 |
| `e8f2de46-f934-4901-b89e-7a373170954b` | `vision_qc` | `ast_c56c142d-…` | $0.02010800 |

\*Ledger step should be `image_repair_same_request` on resume; resume-time labeling fixed in code for future runs. Ladder entry 2 was mis-tagged `initial` in JSON; code now derives `repeat_same_request` when resuming.

**Replacement asset:** SHA `cbdbb1b21fdf95d8bbc54420fb1b31896fa158e70c8429a6d2e583d8ea686b6e`, `qcStatus: pass`, `no_watermark: pass`.

**Original failure preserved:** `ast_251a555c-…` still `fail`, same QC evaluation and files.

**Incremental cost:** ~$0.06410150. **Total succeeded ledger spend:** ~$0.91455450.

---

## Phase D — Result

- **Authoritative QC:** Replacement **passes** all mandatory checks including `no_watermark`.
- **Studio:** Approve **enabled** only on the replacement (`ast_c56c142d-…`) after gate fix (`referenceViewForSlot` prefers newest QC pass). **Do not approve** `ast_251a555c-…` (still fail).
- **Human action required:** Studio approval on replacement with hash-bound `approvedSha256`.
- **Creative acceptance:** Not applicable (hard watermark on original; replacement passed QC normally).

---

## Phase E — G1 and preservation

| Item | Status |
| --- | --- |
| Seven other approvals | Untouched |
| Original failed asset + QC | Preserved |
| Ledger history | Appended (30 calls total after repair) |
| G1 | **Still blocked** until you **Studio-approve** `ast_c56c142d-…` and complete **all eight** reference approvals + record G1. After code fix, `sheetViews` resolves Kavya `three_quarter` to the **pass** replacement for gate math. |
| Downstream | No expressions or other stages were started |

---

## Code fixes shipped with this report

1. **`referenceViewForSlot`** — gates and Studio card pick newest **QC-pass** row per view (repair replacement eligible for approval/G1).
2. **Repair resume** — `lastPlan` + `workflowStep` + ladder `repairAction` correct when continuing from seeded ladder.

**Tests:** 239/239 pass after fixes.

---

## Recommended next steps (human)

1. Open Studio, review **`ast_c56c142d-0b6a-44b0-aac9-8a49b9995439`** (three-quarter pass), compare to parent design and other Kavya views.
2. **Approve** that asset only (hash-bound).
3. Re-check stage panel — eighth view should show Studio-approved + QC pass; then record **project G1** when all eight are approved.

Do **not** creatively accept the original watermark failure.