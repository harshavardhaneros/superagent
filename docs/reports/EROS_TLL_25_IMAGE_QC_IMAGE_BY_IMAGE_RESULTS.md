# TLL 25-image QC — image-by-image results

**Source:** `outputs/THE_LAST_LETTER/repair-campaigns/tll_repair_campaign_2026-12-18_audit/image-by-image-qc-audit.json`  
**Batch:** `tll_full_25_opus_reqc_v2_2026-12-18_live`

## Summary

| Metric | Opus | Independent audit |
|---|---:|---:|
| Pass | 19 | 21 |
| Fail | 6 | 2 |
| Uncertain | — | 2 |

## All assets

| Asset | Stage | Opus | Audit | Group | Opus fail justified? |
|---|---|---|---|---|---|
| `ast_75b64bae-4332-4aa8-9e7d-1f1a57a315b0` | design | pass | pass | A_valid_pass | — |
| `ast_7fc24432-6ce5-405a-bea2-bdc8b6b98709` | design | pass | pass | A_valid_pass | — |
| `ast_860f31c6-7367-4af0-8751-16f5d96c0112` | design | pass | pass | A_valid_pass | — |
| `ast_071b82de-0812-42e6-b94a-32443c48cb05` | design | pass | pass | A_valid_pass | — |
| `ast_0c19519e-2b15-4ce3-856c-702e3e5f3847` | design | fail | fail | B_confirmed_repairable | yes |
| `ast_1fec3a06-8271-4556-84d4-f2dfa502a696` | design | pass | pass | A_valid_pass | — |
| `ast_279a84f3-1f2c-40e1-ac6c-6a280b13f2ad` | back | pass | pass | A_valid_pass | — |
| `ast_f2a4b3fc-f638-4bfa-a0e5-d63728f1f000` | front | pass | pass | A_valid_pass | — |
| `ast_1f319809-cd33-4cbf-bdf0-306d2e1aa4b6` | profile | fail | pass | A_valid_pass | no |
| `ast_829d4081-6ee7-423c-93dd-2750863349d9` | three_quarter | fail | pass | A_valid_pass | no |
| `ast_aab7ba7a-6ad7-4f9b-bdbb-9125ceb6a5f7` | back | pass | pass | A_valid_pass | — |
| `ast_e285c481-1f15-4283-9f45-a92c8775a322` | front | pass | pass | A_valid_pass | — |
| `ast_a1a06b05-368c-438f-908b-bff47b473f31` | profile | fail | fail | B_confirmed_repairable | yes |
| `ast_251a555c-db75-4bf3-92ce-c37c45712663` | three_quarter | fail | uncertain | C_uncertain | — |
| `ast_c56c142d-0b6a-44b0-aac9-8a49b9995439` | three_quarter | fail | uncertain | C_uncertain | — |
| `ast_a934f737-cff0-46b3-82d9-8bdece571817` | angry | pass | pass | A_valid_pass | — |
| `ast_f7179a14-9c13-4ca6-ad00-791eb46b7ea4` | happy | pass | pass | A_valid_pass | — |
| `ast_69d860f8-43c8-4a42-8188-2dd8d3473939` | neutral | pass | pass | A_valid_pass | — |
| `ast_240b11ee-f2ad-40b7-841f-20f6bbf351c6` | sad | pass | pass | A_valid_pass | — |
| `ast_661fe2ff-ef24-4483-9c14-6c78bb9073df` | surprised | pass | pass | A_valid_pass | — |
| `ast_2c00cc9d-0ad4-4728-83f3-2f3209354c11` | angry | pass | pass | A_valid_pass | — |
| `ast_ffbca5fd-ae3c-4730-ae1a-bc824689465f` | happy | pass | pass | A_valid_pass | — |
| `ast_3f877a06-1e63-48ad-bc2b-3c1eedafb263` | neutral | pass | pass | A_valid_pass | — |
| `ast_61157af2-b41d-4777-a079-5cdf3a4bb28a` | sad | pass | pass | A_valid_pass | — |
| `ast_d305f93e-4899-4778-bc07-140cd6f2294b` | surprised | pass | pass | A_valid_pass | — |

Canonical identity refs: **Arjun** `ast_7fc24432-…` · **Kavya** `ast_0c19519e-…` (also Kavya’s failing design option).

## Failed checklist items — detailed review

### `ast_0c19519e-…` — Kavya design

| Item | Opus | Audit |
|---|---|---|
| `character_traits_and_marks` | fail | **Agree** — `MARK_KAVYA_CHEEK_SCAR` (own-left / screen-right) required; frontal framing allows inspection; no distinct scar, only skin texture. |
| `character_design_consistency` | pass | Agree — single coherent face, no corruption. |

### `ast_1f319809-…` — Arjun profile

| Item | Opus | Audit |
|---|---|---|
| `requested_view_match` | fail | **Disagree** — stored image shows perpendicular profile (one eye, side silhouette). Opus described visible far eye / three-quarter; inconsistent with full frame. **Should pass.** |
| `character_identity` | pass | Agree. |

### `ast_829d4081-…` — Arjun three-quarter

| Item | Opus | Audit |
|---|---|---|
| `requested_view_match` | fail (0.72) | **Disagree (too strict)** — moderate three-quarter turn with asymmetric eyes and cheek plane; usable for slot. **Should pass.** |
| `character_identity` | pass | Agree. |

### `ast_a1a06b05-…` — Kavya profile

| Item | Opus | Audit |
|---|---|---|
| `requested_view_match` | fail | **Agree** — both eyes clearly visible; substantial front plane; three-quarter not profile. |
| `character_identity` | pass | Agree. |

### `ast_251a555c-…` — Kavya three-quarter

| Item | Opus | Audit |
|---|---|---|
| `requested_view_match` | fail (0.75) | **Uncertain** — minimal yaw from frontal; may fail strict slot labelling or be accepted for pipeline — **human review**. |
| `character_identity` | pass | Agree. |

### `ast_c56c142d-…` — Kavya three-quarter

| Item | Opus | Audit |
|---|---|---|
| `requested_view_match` | fail (0.72) | **Uncertain** — borderline turn; same as above. |
| `character_identity` | pass | Agree. |

## Passing assets (19 Opus)

Ten expressions and seven other designs/refs were reviewed against task-only criteria; no material trait/view/expression mismatch identified. Full per-item Opus evidence and tokens live in `image-by-image-qc-audit.json` rows.