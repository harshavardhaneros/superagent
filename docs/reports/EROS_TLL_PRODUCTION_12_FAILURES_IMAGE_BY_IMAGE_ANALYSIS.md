# TLL production batch — 12 Opus failures (image-by-image)

**Batch:** `tll_production_full_reqc_2026-12-18_live`  
**Counts:** 13 pass / 12 fail (before 2 adjudications → 15 effective pass)

Compared to earlier `tll_full_25_opus_reqc_v2_2026-12-18_live` (19 pass / 6 fail): more fails because (1) **stale-lineage** originals re-reviewed, (2) **stricter view QC**, (3) **scar still on parent design**, (4) **expression verdict bug** (below), not because v2 checklists added unrelated micro-rows.

| Asset | Stage | Checklist (runtime) | Failed item(s) / verdict driver | Bible requirement | Genuine violation? | Root cause |
|-------|-------|---------------------|--------------------------------|-------------------|------------------|------------|
| `ast_0c19519e…` | Kavya design | `character_design_v2_simple` | `character_traits_and_marks` fail | Own-left cheek scar | **Yes** on parent plate | Missing scar on canonical parent; scar child `ast_f4a114d0…` is separate asset |
| `ast_1fec3a06…` | Kavya design | `character_design_v2_simple` | Semantic fail (submission) | Traits/marks | Audit per submission | v2 watermark re-check; semantic detail |
| `ast_a1a06b05…` | Kavya profile | `reference_view_v2_simple` | `requested_view_match` | True profile | **Yes** | 3q in profile slot (repair attempted; child still 3q) |
| `ast_251a555c…` | Kavya 3q | `reference_view_v2_simple` | `requested_view_match` | Usable 3q | **Borderline** | Near-front yaw; **human review** retained |
| `ast_c56c142d…` | Kavya 3q | `reference_view_v2_simple` | `requested_view_match` | Usable 3q | **Borderline** | Slight yaw; **human review** retained |
| `ast_1f319809…` | Arjun profile | `reference_view_v2_simple` | `requested_view_match` (Opus) | True profile | **No** (audit) | **Adjudicated pass** — true profile |
| `ast_829d4081…` | Arjun 3q | `reference_view_v2_simple` | `requested_view_match` (Opus) | 3q | **No** (audit) | **Adjudicated pass** |
| `ast_2c00cc9d…` | Kavya angry | `v2_simple` | Verdict **fail** / `needs_person` though answers **pass** | Angry expression | **No** | **Bug:** assess used parent refs not `qcApprovedReferences` → `character_identity` mandatory gap; **fixed 2026-12-21** |
| `ast_3f877a06…` | neutral | `v2_simple` | Same pattern | neutral | **No** | Same verifier bug |
| `ast_61157af2…` | sad | `v2_simple` | Same | sad | **No** | Same |
| `ast_d305f93e…` | surprised | `v2_simple` | Same | surprised | **No** | Same |
| `ast_ffbca5fd…` | happy | `v2_simple` | Same | happy | **No** | Same |

## Why more fails than the earlier 19/6 batch

1. **Stale assets** — Ten originals `lineage: stale`; initial production run blocked `record_qc_verdict` until `allowStaleLineage` for append-only batch QC.  
2. **Identity reference** — Expressions compared to parent design `ast_0c19519e` (no scar) while policy expects scar-aware canonical; identity semantic pass but **server verdict** failed on checklist gap.  
3. **View strictness** — `reference_view_v2_simple` consistently rejects 3q in profile slots (correct policy).  
4. **Not checklist version drift** — Runtime metadata shows v2_simple family throughout production live JSONs.

## Actions

- **Fixed:** `recordIndependentQcVerdict` → `qcApprovedReferences` for assess path.  
- **Fixed:** `world_bible_qc` in MCP packet.  
- **No change:** Two uncertain Kavya 3q (human review).  
- **No paid retry:** Kavya profile repair already failed one generation (`ast_6fd21fed…`).