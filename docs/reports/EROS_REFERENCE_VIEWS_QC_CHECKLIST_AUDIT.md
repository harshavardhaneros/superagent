# EROS — Reference Views QC Checklist Audit

**Deliverable:** `character_reference_sheet`  
**Historical checklist on gallery:** `reference_view_v1`  
**New checklist (future QC):** `reference_view_v2_simple`

## Previous checklist (`reference_view_v1`)

Source: `src/qc/reference-view-semantic.ts` (pre-simplification), `reference-view-checklist.ts` (`adjustReferenceViewChecks`), historical packets in `qcsub_*` for nine reference assets.

| Item ID | Question | What it checks | Required evidence | Strictness |
| --- | --- | --- | --- | --- |
| `requested_view_match` | Requested reference view orientation | front / back / profile / three_quarter | Task metadata view | Appropriate |
| `character_identity` | Match approved identity | Face/silhouette vs parent design; view-tweaked copy on back | Parent design reference | Moderate |
| `appearance_proportions` | Appearance and proportions vs card + design | Age, skin, hair, height cm, build on every view | Parent ref + card | High — duplicates identity; height on partial views |

**Semantic item count:** 3 (+ same technical block as other image assets).

### Unnecessary strict rules identified

- `appearance_proportions` repeats `character_identity` and card facts already in parent design comparison.
- Head-and-shoulders framing still scored “178 cm” style height language.
- Multiple identity channels increase reviewer variance without improving view usability.

View-specific rules in `adjustReferenceViewChecks` remain valuable for **identity** on back/profile; `appearance_proportions` Na/head-shoulders notes are retired with v2_simple.

## Simplified checklist (`reference_view_v2_simple`)

| Item ID | Question | What it checks | Evidence | Strictness |
| --- | --- | --- | --- | --- |
| `requested_view_match` | Shows requested orientation? | View angle only | Metadata view label | Task-critical |
| `character_identity` | Consistent with approved design? | Same person where visible; back = hair/silhouette | Parent design ref | View-aware (via `adjustReferenceViewChecks`) |

**Final semantic item count:** 2.

### View-specific evaluation rules

| View | `requested_view_match` | `character_identity` |
| --- | --- | --- |
| front | Faces camera | Face + hair vs design |
| back | Turned away; no face required | Hair, shoulders, silhouette |
| profile | Perpendicular profile | Nose/jaw silhouette |
| three_quarter | 30–60° turn | Visible features vs design |

Features hidden by the requested view must not fail identity.

## Implementation

- Builder: `src/qc/reference-view-semantic.ts`
- View tweaks: `src/qc/reference-view-checklist.ts`
- Registry: `CHECKLIST_VERSION_REFERENCE_VIEW`