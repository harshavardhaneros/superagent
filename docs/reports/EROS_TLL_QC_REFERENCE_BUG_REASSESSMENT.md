# EROS — TLL QC reference-handling bug reassessment

**Date:** 2026-12-21  
**Batch preserved:** `tll_production_full_reqc_2026-12-18_live` (25 Opus live JSONs unchanged)  
**Reassessment artifact:** `outputs/THE_LAST_LETTER/production-executions/tll_production_2026-12-18/reference-bug-reassessments.json`  
**Append-only corrections:** `outputs/THE_LAST_LETTER/production-executions/effective-qc-corrections.json`  
**No new Opus calls.**

## Root cause

`getQcPacketForAsset` / MCP `world_bible_qc` supplied **`qcApprovedReferences()`** (canonical approved design identity) to Claude.

`recordIndependentQcVerdict` previously called `assessStoredImage` with raw **`asset.referenceAssetIds`** mapped to `role: "reference"`. For TLL expressions that list held four sheet views while the packet held a single canonical design reference. **`character_identity`** was therefore **mandatory but not checkable** (`mandatoryGap`), forcing a server **fail** / `needs_person` even when Opus answered **pass** on all semantic items.

**Code fix (already in tree):** `record-independent-verdict.ts` line ~96 uses `qcApprovedReferences(store, projectId, asset)` for assessment, matching the packet.

## Affected assets (reference mismatch → corrected pass)

| Asset ID | Type | Opus semantics | Original server | Corrected effective | QC approved ref |
| --- | --- | --- | --- | --- | --- |
| `ast_2c00cc9d-0ad4-4728-83f3-2f3209354c11` | expression | identity pass, expression pass | fail / needs_person | **pass** / clear | `ast_0c19519e-2b15-4ce3-856c-702e3e5f3847` |
| `ast_3f877a06-1e63-48ad-bc2b-3c1eedafb263` | expression | pass / pass | fail / needs_person | **pass** / clear | same canonical design |
| `ast_61157af2-b41d-4777-a079-5cdf3a4bb28a` | expression | pass / pass | fail / needs_person | **pass** / clear | same |
| `ast_d305f93e-4899-4778-bc07-140cd6f2294b` | expression | pass / pass | fail / needs_person | **pass** / clear | same |
| `ast_ffbca5fd-…` | expression | pass / pass | fail / needs_person | **pass** / clear | same |

Raw `referenceAssetIds` on these rows were the four-view sheet set (`ast_e285c481…`, `ast_c56c142d…`, `ast_aab7ba7a…`, `ast_a1a06b05…`); reassessment with that raw set reproduces the original server fail.

## Full production scan (25 assets)

- **25/25** production live JSONs reassessed with stored Opus answers and corrected reference wiring (`EROS_QC_CANONICAL_DESIGN_IDENTITY=1`).
- **5** rows match the reference-mismatch pattern above (all `expression_set`).
- **0** additional assets received an effective pass correction without genuine Opus semantic passes on the failed items.
- **Remaining failures** (7 expression/view/profile failures with real Opus semantic fails, adjudications, scar/profile repair children, uncertain human-review slots) are unchanged.
- **No second bug** found beyond reference mismatch on this batch; other fails align with Opus semantic answers or true view/identity failures.

## Effective verdict mechanism

Append-only **`effective-qc-corrections.json`** records `bugCode: reference_mismatch` with pointers to the original `submissionId` and preserved live JSON. Dashboard effective verdict order: **adjudication → correction → production live → dry live**.

## Verification commands

```bash
npx tsx scripts/production/tll-qc-reference-reassess.ts
npx tsx --test tests/unit/record-independent-qc-references.test.ts
```