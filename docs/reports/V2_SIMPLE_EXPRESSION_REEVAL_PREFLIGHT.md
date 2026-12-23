# v2_simple expression vision re-evaluation — preflight

**Status:** Preflight only — **no paid Gemini calls executed**  
**Checklist:** `v2_simple` (`character_identity`, `requested_expression_present` + local CPU technical)  
**Model (quoted):** `gemini-3.1-pro-preview`  
**Authorization phrase required:** `AUTHORIZE PAID VISION QC`  
**Historical v1 batch preserved:** `evq_2026-12-16T10-23-24-158Z_3a79de19` (unchanged)

## Call count and cost

| Metric | Value |
|--------|-------|
| Assets | 10 |
| Semantic vision calls needed | **10** (no reusable v2_simple evaluations on disk) |
| Estimate per call | **$0.052400** |
| **Estimate total** | **$0.5240** |
| Technical QC | Local CPU only (no provider) |
| Ledger remaining (at preflight) | See `outputs/THE_LAST_LETTER/expression-vision-reeval-v2-simple-preflight.json` |

Execute when authorized:

```bash
EROS_OUTPUT_ROOT=outputs EROS_AUTHORIZE_VISION_QC_BATCH="AUTHORIZE PAID VISION QC" \
  npx tsx scripts/live-expression-vision-reeval.ts --execute
```

New results write to `expression-vision-reeval/<new-batch-id>/` and pointer `expression-vision-reeval/latest-v2-simple-batch.json` (does **not** replace v1 batch folder).

## Assets (ID + SHA-256)

| # | Asset ID | SHA-256 | Character | Expression | v1 batch verdict | Local technical |
|---|----------|---------|-----------|------------|------------------|-----------------|
| 1 | ast_2c00cc9d-0ad4-4728-83f3-2f3209354c11 | *(see preflight JSON)* | Kavya | angry | pass | pass |
| 2 | ast_3f877a06-1e63-48ad-bc2b-3c1eedafb263 | *(see preflight JSON)* | Kavya | happy | pass | pass |
| 3 | ast_61157af2-b41d-4777-a079-5cdf3a4bb28a | *(see preflight JSON)* | Kavya | sad | fail | pass |
| 4 | ast_661fe2ff-ef24-4483-9c14-6c78bb9073df | *(see preflight JSON)* | Kavya | surprised | pass | pass |
| 5 | ast_a934f737-cff0-46b3-82d9-8bdece571817 | *(see preflight JSON)* | Arjun | angry | pass | pass |
| 6 | ast_d305f93e-4899-4778-bc07-140cd6f2294b | *(see preflight JSON)* | Arjun | happy | pass | pass |
| 7 | ast_f7179a14-9c13-4ca6-ad00-791eb46b7ea4 | *(see preflight JSON)* | Arjun | neutral | pass | pass |
| 8 | ast_69d860f8-43c8-4a42-8188-2dd8d3473939 | *(see preflight JSON)* | Arjun | neutral | pass | pass |
| 9 | ast_ffbca5fd-ae3c-4730-ae1a-bc824689465f | *(see preflight JSON)* | Kavya | happy | fail (uncertain) | pass |
| 10 | ast_240b11ee-f2ad-40b7-841f-20f6bbf351c6 | *(see preflight JSON)* | Arjun | sad | fail (uncertain) | pass |

Full hashes and reference IDs: `outputs/THE_LAST_LETTER/expression-vision-reeval-v2-simple-preflight.json`