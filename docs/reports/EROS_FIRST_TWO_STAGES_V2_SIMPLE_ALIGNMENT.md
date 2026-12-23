# EROS — First Two Stages vs Expression v2_simple Alignment

## Comparison

| Principle | Expression `v2_simple` | Character design `character_design_v2_simple` | Reference views `reference_view_v2_simple` |
| --- | --- | --- | --- |
| Task-specific | Yes — emotion label | Yes — bible design option | Yes — requested view |
| Number of semantic checks | 2 | 2 | 2 |
| Identity verification | `character_identity` vs refs | `design_matches_character_brief` | `character_identity` vs parent design |
| Reference usage | Approved identity refs | Optional identity refs | Required parent design ref when attached |
| Visual defect checking | Implicit in expression read | `no_major_visual_defects` | Implicit in usability of view |
| Uncertainty handling | `not_visible` / low confidence | Same; marks when visible only | Hidden features not scored |
| Unnecessary strict rules | Removed micro expression rows | Removed film_style split + triple identity | Removed `appearance_proportions` duplicate |

## Checklist selection

- `src/qc/checklist-v2.ts` → `buildImageChecklist({ deliverableType, referenceView, ... })`
- `src/qc/task-qc-registry.ts` → `resolveTaskQcMetadata(deliverableType)` sets `checklistVersion` and `taskType`
- Expression retain `v2_simple` unchanged (`expression-checklist.ts`)

Historical submissions keep their recorded `checklistVersion` (`character_design_v1`, `reference_view_v1` on the TLL gallery). New runs record `*_v2_simple`.

## Verdict vs UI vs G1

- **Overall `verdict`:** semantic + mandatory technical answers (`verdictFrom` / `enforce.ts`).
- **Semantic all pass but `verdict: fail`:** usually deterministic technical fail (e.g. `no_watermark` corner contrast on `character_design` — see `qcsub_1797507064976_ast_071b`).
- **`workflowState: needs_person`:** QC uncertainty (low confidence &lt; 0.6 on a pass, mandatory `not_visible`, or mandatory checklist gap) — **not** G1 Look & Voice Lock. Under `g1_only`, per-image studio approval is not required until the G1 gate.
- Gallery batch metric “QC uncertainty” counts `workflowState === needs_person` (no historical submission used `verdict: needs_person`).

## Reference roles

- Design options: `character_identity` role on attached refs (`reference-roles.ts`).
- Reference views: parent approved `character_design` as `character_identity`.
- Expressions: unchanged `v2_simple` mapping.