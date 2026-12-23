# Existing image re-QC — deferred independent QC (execute results)

**Date:** 2026-12-17  
**Fixture:** `fixtures/the-last-letter/project.json`  
**Environment:** `EROS_SEMANTIC_REVIEWER=defer_to_agent`

---

## Pre-execution verification (code review)

| Requirement | Verified in |
|-------------|-------------|
| Deterministic technical QC | `assessStoredImage()` in execute loop (`scripts/independent-qc-reeval.ts:114–125`) |
| Independent packets | `getQcPacketForAsset()` (`:100–108`) |
| No Qwen / `collectSemanticAnswers` | Script has **no** imports of semantic reviewer or llama |
| No Gemini / paid vision | Script has **no** provider or `workflow-vision-reviewer` |
| No generation / repair | Script only reads assets and writes under `independent-qc-reeval/` |
| No `qc.json` overwrite | Only `writeFileSync` to `batchDir`; **no** `writeIndependentQc` |
| Default defer mode | `resolveSemanticReviewerMode()` + explicit `semanticReviewerMode: "defer_to_agent"` on assess |

`recordIndependentQcVerdict` is **not** invoked by the script.

---

## Batch execution

**Command:**

```bash
EROS_SEMANTIC_REVIEWER=defer_to_agent node --experimental-strip-types scripts/independent-qc-reeval.ts \
  --execute --fixture fixtures/the-last-letter/project.json
```

| Field | Value |
|--------|--------|
| **Batch ID** | `iqc_2026-12-17T06-46-40-003Z_046145bd` |
| **Batch directory** | `outputs/THE_LAST_LETTER/independent-qc-reeval/iqc_2026-12-17T06-46-40-003Z_046145bd/` |
| **Reviewer configuration** | `defer_to_agent:v1` (`DEFER_REVIEWER_CONFIG_ID`) |
| **Eligible assets** | 25 |
| **Packets written** | **25** |
| **Skipped** | 0 |
| **Packet failures** | 0 |
| **Paid API calls** | **0** |

---

## Aggregate results

| Metric | Count |
|--------|------:|
| Technical checks all pass (deterministic) | 22 |
| Technical fail (any mandatory technical item) | 3 |
| Assets with `workflowState: needs_person` | 25 |
| Total pending semantic checklist rows (batch) | 49 |
| False semantic `pass` on pending rows | 0 |
| Status `pending_semantic_review` | 25 |

**Technical failures (deterministic `no_watermark`):**

- `ast_071b82de-0812-42e6-b94a-32443c48cb05`
- `ast_1fec3a06-8271-4556-84d4-f2dfa502a696`
- `ast_251a555c-db75-4bf3-92ce-c37c45712663`

**Interpretation:** No asset is fully QC-complete. Every asset awaits independent qc-reviewer semantic verdict (`verdictIfSubmittedNow: fail` with pending items). This batch does **not** replace historical QC passes.

---

## Historical record preservation

| Artifact | Result |
|----------|--------|
| All `assets/*/qc.json` | **Unchanged** (SHA-256 inventory match before/after) |
| `outputs/THE_LAST_LETTER/manifest.json` | Unchanged (`c9c09018…`) |
| `outputs/THE_LAST_LETTER/provider_calls.json` (ledger) | Unchanged (`3eea766e…`) |
| `qc-evaluations/*` file count | 25 (unchanged; batch did not write evaluations) |
| New images / repairs | None |

G1 and studio approvals remain whatever they were on disk; this batch did not call gate or approval APIs.

---

## Per-asset summary

Each row: `workflowState` = `needs_person`; `verdictDefer` = `fail`; `status` = `pending_semantic_review`. Target image present on all 25.

| Asset ID | SHA-256 (prefix) | Checklist | Tech OK | Tech fail items | Pending semantic | Ref images |
|----------|------------------|-----------|---------|-----------------|------------------|------------|
| ast_071b82de-0812-42e6-b94a-32443c48cb05 | abab30c7dbb9 | character_design_v1 | no | no_watermark | 5 | 0 |
| ast_0c19519e-2b15-4ce3-856c-702e3e5f3847 | c57e6e3cf6e4 | character_design_v1 | yes | — | 5 | 0 |
| ast_1f319809-cd33-4cbf-bdf0-306d2e1aa4b6 | 5a9927cf4b34 | reference_view_v1 | yes | — | 1 | 1 |
| ast_1fec3a06-8271-4556-84d4-f2dfa502a696 | a08a5a50db5e | character_design_v1 | no | no_watermark | 5 | 0 |
| ast_240b11ee-f2ad-40b7-841f-20f6bbf351c6 | 48a9f4985308 | v2_simple | yes | — | 1 | 4 |
| ast_251a555c-db75-4bf3-92ce-c37c45712663 | 68cca2346b7e | reference_view_v1 | no | no_watermark | 1 | 1 |
| ast_279a84f3-1f2c-40e1-ac6c-6a280b13f2ad | db83f839d0cf | reference_view_v1 | yes | — | 1 | 1 |
| ast_2c00cc9d-0ad4-4728-83f3-2f3209354c11 | 20750f5b3080 | v2_simple | yes | — | 1 | 4 |
| ast_3f877a06-1e63-48ad-bc2b-3c1eedafb263 | d3c400fc6487 | v2_simple | yes | — | 1 | 4 |
| ast_61157af2-b41d-4777-a079-5cdf3a4bb28a | e06f33eb5e10 | v2_simple | yes | — | 1 | 4 |
| ast_661fe2ff-ef24-4483-9c14-6c78bb9073df | 8f74905a45df | v2_simple | yes | — | 1 | 4 |
| ast_69d860f8-43c8-4a42-8188-2dd8d3473939 | 3e6d30469513 | v2_simple | yes | — | 1 | 4 |
| ast_75b64bae-4332-4aa8-9e7d-1f1a57a315b0 | 2ebfa21390de | character_design_v1 | yes | — | 5 | 0 |
| ast_7fc24432-6ce5-405a-bea2-bdc8b6b98709 | f09501bdde3f | character_design_v1 | yes | — | 5 | 0 |
| ast_829d4081-6ee7-423c-93dd-2750863349d9 | afdce5aa5690 | reference_view_v1 | yes | — | 1 | 1 |
| ast_860f31c6-7367-4af0-8751-16f5d96c0112 | efc0d73f1d4b | character_design_v1 | yes | — | 5 | 0 |
| ast_a1a06b05-368c-438f-908b-bff47b473f31 | 9eb32d04743f | reference_view_v1 | yes | — | 1 | 1 |
| ast_a934f737-cff0-46b3-82d9-8bdece571817 | 9eecf4eee991 | v2_simple | yes | — | 1 | 4 |
| ast_aab7ba7a-6ad7-4f9b-bdbb-9125ceb6a5f7 | 157256d4f78f | reference_view_v1 | yes | — | 1 | 1 |
| ast_c56c142d-0b6a-44b0-aac9-8a49b9995439 | cbdbb1b21fdf | reference_view_v1 | yes | — | 1 | 1 |
| ast_d305f93e-4899-4778-bc07-140cd6f2294b | 8ca6283fa6f8 | v2_simple | yes | — | 1 | 4 |
| ast_e285c481-1f15-4283-9f45-a92c8775a322 | f847e3a10d83 | reference_view_v1 | yes | — | 1 | 1 |
| ast_f2a4b3fc-f638-4bfa-a0e5-d63728f1f000 | d90fc8318419 | reference_view_v1 | yes | — | 1 | 1 |
| ast_f7179a14-9c13-4ca6-ad00-791eb46b7ea4 | fa59c2471b8f | v2_simple | yes | — | 1 | 4 |
| ast_ffbca5fd-ae3c-4730-ae1a-bc824689465f | 9877dc685fc0 | v2_simple | yes | — | 1 | 4 |

Full per-asset JSON: `batchDir/<assetId>.json` (includes `packetId`, `technicalQc`, `pendingSemanticItems`, image hashes).

---

## Next steps (out of scope for this batch)

1. Independent **qc-reviewer** judges each packet (references + target bytes in batch metadata).
2. Submit validated answers via `recordIndependentQcVerdict` (separate from this append-only batch).
3. Do **not** treat this batch as production QC pass or G1 eligibility.