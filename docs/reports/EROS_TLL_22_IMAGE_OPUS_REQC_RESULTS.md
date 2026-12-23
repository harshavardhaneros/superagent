# EROS — TLL 22-image Opus re-QC results

**Date:** 2026-12-18  
**Live batch:** `tll_v2_simple_reqc_live_2026-12-18_prep`

## Summary

| Metric | Count |
| --- | ---: |
| Eligible | 22 |
| Reviewed (Opus) | 22 |
| QC **pass** | 17 |
| QC **fail** | 5 |
| `needs_person` | 0 |
| Pending | 0 |
| Excluded | 3 |

**Total actual spend (provider):** USD **2.766387**  
**Usage source:** `claude_code_total_cost_usd` on all 22 sessions.

### Token totals (summed per session)

| Category | Tokens |
| --- | ---: |
| Input | 448 |
| Output | 5,928 |
| Cache read | 1,270,850 |
| Cache creation | 582,952 |

### QC failures (semantic verdict `fail`, workflow still `clear`)

| Asset | Stage | Checklist |
| --- | --- | --- |
| `ast_0c19519e-2b15-4ce3-856c-702e3e5f3847` | Kavya design | `character_design_v2_simple` |
| `ast_1f319809-cd33-4cbf-bdf0-306d2e1aa4b6` | Arjun profile | `reference_view_v2_simple` |
| `ast_829d4081-6ee7-423c-93dd-2750863349d9` | Arjun three_quarter | `reference_view_v2_simple` |
| `ast_a1a06b05-368c-438f-908b-bff47b473f31` | Kavya profile | `reference_view_v2_simple` |
| `ast_c56c142d-0b6a-44b0-aac9-8a49b9995439` | Kavya three_quarter | `reference_view_v2_simple` |

Details and answers: per-asset JSON under `.../live/<assetId>.json` and matching `qcsub_*` submissions with `batchId` = live batch.

## Per-image token and cost table

Provider total is authoritative. Token-derived breakdown in each live JSON `cost` object uses `data/pricing/claude-opus-5-5.json`.

| Asset | Checklist | Verdict | In | Out | Cache R | Cache W | Actual USD | Submission |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| ast_7fc24432… | character_design_v2_simple | pass | 18 | 180 | 52637 | 18371 | 0.1379 | qcsub_1797578521135_ast_7fc2 |
| ast_860f31c6… | character_design_v2_simple | pass | 16 | 148 | 45173 | 14662 | 0.0954 | qcsub_1797578548015_ast_860f |
| ast_75b64bae… | character_design_v2_simple | pass | 16 | 142 | 45309 | 15126 | 0.1010 | qcsub_1797578569653_ast_75b6 |
| ast_0c19519e… | character_design_v2_simple | fail | 18 | 158 | 51938 | 18052 | 0.1062 | qcsub_1797578593457_ast_0c19 |
| ast_279a84f3… | reference_view_v2_simple | pass | 18 | 182 | 50940 | 19212 | 0.1081 | qcsub_1797578615487_ast_279a |
| ast_f2a4b3fc… | reference_view_v2_simple | pass | 18 | 188 | 51112 | 19222 | 0.1060 | qcsub_1797578636267_ast_f2a4 |
| ast_1f319809… | reference_view_v2_simple | fail | 18 | 192 | 51044 | 19706 | 0.1137 | qcsub_1797578661816_ast_1f31 |
| ast_829d4081… | reference_view_v2_simple | fail | 18 | 192 | 50826 | 19362 | 0.1125 | qcsub_1797578683911_ast_829d |
| ast_aab7ba7a… | reference_view_v2_simple | pass | 18 | 170 | 51254 | 19398 | 0.1088 | qcsub_1797578706249_ast_aab7 |
| ast_e285c481… | reference_view_v2_simple | pass | 18 | 182 | 50812 | 18890 | 0.1086 | qcsub_1797578726920_ast_e285 |
| ast_a1a06b05… | reference_view_v2_simple | fail | 18 | 172 | 50892 | 19432 | 0.1112 | qcsub_1797578751598_ast_a1a0 |
| ast_c56c142d… | reference_view_v2_simple | fail | 20 | 175 | 57626 | 22884 | 0.1160 | qcsub_1797578775587_ast_c56c |
| ast_a934f737… | v2_simple | pass | 24 | 276 | 69676 | 35886 | 0.1433 | qcsub_1797578801657_ast_a934 |
| ast_f7179a14… | v2_simple | pass | 22 | 646 | 57451 | 35578 | 0.1430 | qcsub_1797578826748_ast_f717 |
| ast_69d860f8… | v2_simple | pass | 22 | 625 | 57234 | 35231 | 0.1415 | qcsub_1797578854402_ast_69d8 |
| ast_240b11ee… | v2_simple | pass | 22 | 656 | 57361 | 35563 | 0.1465 | qcsub_1797578881307_ast_240b |
| ast_661fe2ff… | v2_simple | pass | 24 | 266 | 69823 | 35895 | 0.1420 | qcsub_1797578905367_ast_661f |
| ast_2c00cc9d… | v2_simple | pass | 24 | 278 | 70030 | 36297 | 0.1463 | qcsub_1797578930414_ast_2c00 |
| ast_ffbca5fd… | v2_simple | pass | 24 | 278 | 69942 | 35991 | 0.1442 | qcsub_1797578955436_ast_ffbc |
| ast_3f877a06… | v2_simple | pass | 24 | 266 | 69886 | 35888 | 0.1416 | qcsub_1797578982947_ast_3f87 |
| ast_61157af2… | v2_simple | pass | 24 | 278 | 69957 | 36172 | 0.1480 | qcsub_1797579008870_ast_6115 |
| ast_d305f93e… | v2_simple | pass | 24 | 278 | 69927 | 36134 | 0.1444 | qcsub_1797579035397_ast_d305 |

**Average actual cost per image:** USD **0.1257**

## Excluded (unchanged)

Three Kavya `no_watermark` assets — not sent to Opus (see integrity report).