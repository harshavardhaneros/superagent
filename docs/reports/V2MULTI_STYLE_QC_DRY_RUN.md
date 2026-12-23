# v2multi-style QC — re-QC dry run

**Date:** 2026-12-17  
**Command:**  
`node --experimental-strip-types scripts/independent-qc-reeval.ts --dry-run --fixture fixtures/the-last-letter/project.json`

## Configuration

| Setting | Value |
|---------|--------|
| Semantic mode | `defer_to_agent` (default) |
| Reviewer configuration ID | `defer_to_agent:v1` |
| Automatic semantic models | **None** |
| Paid API calls | **0** |

## Inventory summary (The Last Letter)

| Metric | Count |
|--------|------:|
| Total current image assets | 25 |
| Prior `qc.json` on disk | 25 |
| Semantic status `pending_agent` | 25 |
| Cache reusable (`defer_to_agent` provenance) | 0 |
| Needs human / agent semantic review | 25 |

Per-asset rows in dry-run JSON include: `assetId`, `sha256`, `checklistVersion`, `technicalStatus`, `semanticStatus`, `reviewerMode`, `cacheReusable`, `needsHumanReview`.

## Execute mode (not run in this task)

`--execute` writes **append-only** pending packets under  
`outputs/THE_LAST_LETTER/independent-qc-reeval/<batchId>/`  
without modifying `assets/*/qc.json` or historical `qc-evaluations`.

## Historical records

No changes to prior QC evaluations, G1, approvals, or ledger.