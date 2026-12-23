# THE LAST LETTER — Arjun & Kavya re-QC (final)

**Date:** 2026-12-17  
**Batch:** `tll_smoke_reqc_2026-12-17T11-14-55-948Z_46cb7c80`

## Summary

| Character | Asset ID | New verdict | Workflow | Submission ID | Reviewer cost (session) |
| --- | --- | --- | --- | --- | --- |
| Kavya Raman | `ast_d305f93e-4899-4778-bc07-140cd6f2294b` | **pass** | clear | `qcsub_1797506136558_ast_d305` | USD 0.2305 (smoke session) |
| Arjun Dev | `ast_661fe2ff-ef24-4483-9c14-6c78bb9073df` | **pass** | clear | `qcsub_1797506287556_ast_661f` | USD 0.1493 (successful session)* |

\* Arjun first post-smoke attempt (USD 0.2227) failed to persist: evidence exceeded the then-300-character limit (misleading error). After raising max to **400** and clarifying reviewer instructions, the retry succeeded.

## Kavya

- Target hash unchanged: `8ca6283f…`
- References: four approved `character_reference_sheet` views (`character_reference_view` roles in packet)
- Checklist: `v2_simple` — identity + surprised expression both **pass** with image-grounded evidence
- Historical incident submission **`qcsub_1797505136801_ast_d305`** unchanged (fail / needs_person)

## Arjun

- Target hash: `8f74905a…`
- References: four approved sheets (front, three_quarter, back, profile)
- Checklist: `v2_simple` — identity (mole on screen-left / own right) + surprised expression **pass**
- Historical **`qcsub_1797505171558_ast_661f`** unchanged

## Delivery evidence

Both successful runs: 7× `get_qc_picture`, `record_qc_verdict:ok`, `claude-opus-5-5`, answers cite picture indices / crops vs references.

## Total QC spend (this batch, reconciled)

**USD 0.6025** (smoke + failed Arjun + successful Arjun) — under USD 8.00 cap.

## Integrity

| Historical file | SHA-256 (unchanged) |
| --- | --- |
| `qcsub_1797505136801_ast_d305.json` | `2a7306d71a148484514a9ef926ab299d6556bbdb097c1a040b9ffb2d52afb5e4` |
| `qcsub_1797505171558_ast_661f.json` | `89bada2abc1bf58fc6870b92d05ff0170e070fab50a60ac6d5e7fe2b371c768e` |