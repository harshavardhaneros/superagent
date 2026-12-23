# Last Letter — expression vision re-QC preflight (2026-12-16)

**Status:** Batch **completed** 2026-12-16 — see [LAST_LETTER_EXPRESSION_VISION_QC_BATCH_RESULTS.md](./LAST_LETTER_EXPRESSION_VISION_QC_BATCH_RESULTS.md).

## Authorization required before execution

This batch is **separate** from repair or image-generation grants.

```bash
EROS_OUTPUT_ROOT=outputs EROS_AUTHORIZE_VISION_QC_BATCH="AUTHORIZE PAID VISION QC" \
  npx tsx scripts/live-expression-vision-reeval.ts --execute
```

Confirm phrase: `AUTHORIZE PAID VISION QC`

## Model and cost

| Item | Value |
| --- | --- |
| Model | `gemini-3.1-pro-preview` |
| Vision calls | **10** (one per expression asset) |
| Images per call | ~**7** (target + 4 sheet references + 2 eyebrow crops) |
| Estimate per call | ~**$0.0524** |
| **Estimate total** | ~**$0.52** (ceiling quote) |
| Ledger budget | $50.00 |
| Remaining (pre-batch) | ~**$48.30** |
| Call slots remaining | **150** / 200 |

Every call uses `executeVisionPaidCall` → `ProviderCallBook.reserve` → `workflowStep: vision_qc`.

## Outputs (execute phase)

New evaluations only under:

`outputs/THE_LAST_LETTER/expression-vision-reeval/<batchId>/`

**Not modified:** `assets/*/qc.json`, `qc-evaluations/*.json`, approvals, generation ledger history (new rows append only).

## Checklist validation

All 10 assets: **18** checklist rows, **12** semantic items, **zero** legacy items (`expression_match`, `mouth_and_brow`, shot-wide `framing`, etc.).

Reviewer receives expression bible JSON via `expressionSpecForReviewer` in workflow vision instruction.

## Asset roster

| Asset ID | Character | Expression | Old verdict |
| --- | --- | --- | --- |
| ast_a934f737-cff0-46b3-82d9-8bdece571817 | Arjun | angry | fail |
| ast_f7179a14-9c13-4ca6-ad00-791eb46b7ea4 | Arjun | happy | fail |
| ast_69d860f8-43c8-4a42-8188-2dd8d3473939 | Arjun | neutral | fail |
| ast_240b11ee-f2ad-40b7-841f-20f6bbf351c6 | Arjun | sad | fail |
| ast_661fe2ff-ef24-4483-9c14-6c78bb9073df | Arjun | surprised | fail |
| ast_2c00cc9d-0ad4-4728-83f3-2f3209354c11 | Kavya | angry | fail |
| ast_ffbca5fd-ae3c-4730-ae1a-bc824689465f | Kavya | happy | fail |
| ast_3f877a06-1e63-48ad-bc2b-3c1eedafb263 | Kavya | neutral | fail |
| ast_61157af2-b41d-4777-a079-5cdf3a4bb28a | Kavya | sad | fail |
| ast_d305f93e-4899-4778-bc07-140cd6f2294b | Kavya | surprised | fail |

Kavya references: front / three_quarter / back / profile sheet assets on `ast_e285c481…` design lineage.  
Arjun references: four views on `ast_f2a4b3fc…` front parent.

Machine-readable preflight: `outputs/THE_LAST_LETTER/expression-vision-reeval-preflight.json`