# THE LAST LETTER — final asset status and lineage (production)

**Artifact:** `outputs/THE_LAST_LETTER/production-executions/tll_production_2026-12-18/final-asset-inventory.json`

## Repair lineage (accepted children)

| Role | Parent | Child | Child QC | Notes |
|------|--------|-------|----------|-------|
| Kavya design scar | `ast_0c19519e-2b15-4ce3-856c-702e3e5f3847` | `ast_f4a114d0-44f3-4fc5-92c9-a0860b8ef588` | Technical + Opus **pass** | Operational identity ref for repairs; **G1 not auto-approved** |
| Kavya profile attempt | `ast_a1a06b05-368c-438f-908b-bff47b473f31` | `ast_6fd21fed-420d-4961-8213-b6af821a7cdb` | Technical pass; Opus **fail** | Not accepted; parent remains historical record |

## 25 originals — status matrix

| Original asset | Stage | Hist. Opus | Prod. re-QC | Adjudicated | Effective | Human review | Repair note | Prod. QC $ |
|----------------|-------|------------|-------------|-------------|-----------|--------------|-------------|------------|
| ast_75b64bae… | design | pass | pass | — | pass | no | original | 0.1005 |
| ast_7fc24432… | design | pass | pass | — | pass | no | original | 0.0946 |
| ast_860f31c6… | design | pass | pass | — | pass | no | original | 0.0995 |
| ast_071b82de… | design | pass | pass | — | pass | no | original | 0.1239 |
| ast_0c19519e… | design | fail | fail | — | fail | no | superseded_by_scar_child | 0.1206 |
| ast_1fec3a06… | design | pass | fail | — | fail | no | original | 0.1336 |
| ast_279a84f3… | back | pass | pass | — | pass | no | original | 0.1094 |
| ast_f2a4b3fc… | front | pass | pass | — | pass | no | original | 0.1088 |
| ast_1f319809… | profile | fail | fail | **pass** | pass | no | original | 0.1197 |
| ast_829d4081… | three_quarter | fail | fail | **pass** | pass | no | original | 0.1182 |
| ast_aab7ba7a… | back | pass | pass | — | pass | no | original | 0.1067 |
| ast_e285c481… | front | pass | pass | — | pass | no | original | 0.1246 |
| ast_a1a06b05… | profile | fail | fail | — | fail | no | repair_qc_failed | 0.1157 |
| ast_251a555c… | three_quarter | fail | fail | — | fail | **yes** | original | 0.1179 |
| ast_c56c142d… | three_quarter | fail | fail | — | fail | **yes** | original | 0.1218 |
| ast_a934f737… | angry | pass | pass | — | pass | no | original | 0.1093 |
| ast_f7179a14… | happy | pass | pass | — | pass | no | original | 0.1070 |
| ast_69d860f8… | neutral | pass | pass | — | pass | no | original | 0.1051 |
| ast_240b11ee… | sad | pass | pass | — | pass | no | original | 0.1088 |
| ast_661fe2ff… | surprised | pass | pass | — | pass | no | original | 0.1082 |
| ast_2c00cc9d… | angry | pass | fail | — | fail | no | original | 0.1055 |
| ast_ffbca5fd… | happy | pass | fail | — | fail | no | original | 0.1112 |
| ast_3f877a06… | neutral | pass | fail | — | fail | no | original | 0.1092 |
| ast_61157af2… | sad | pass | fail | — | fail | no | original | 0.1052 |
| ast_d305f93e… | surprised | pass | fail | — | fail | no | original | 0.1097 |

**Effective pass (excl. human-review slots):** 15 (13 production pass + 2 adjudications).

## Watermark v2 verification (three prior exclusions)

Re-checked in finalize; detector v2 pass on:

- `ast_1fec3a06-8271-4556-84d4-f2dfa502a696`
- `ast_071b82de-0812-42e6-b94a-32443c48cb05`
- `ast_251a555c-db75-4bf3-92ce-c37c45712663`

Original v1 technical failures remain in historical records; production Opus semantic results persisted for all three in the production batch.