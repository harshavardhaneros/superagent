# Task-specific QC pipeline audit

**Repository:** `/devwork/harsha/super_agent`  
**Date:** 2026-12-16  
**Expression canonical batch (unchanged):** `evq_2026-12-16T11-29-27-967Z_6b7ed433` (`v2_simple`, 10/10 pass)

---

## 1. Confirmation: `v2_simple` was not applied to non-expression assets

- `expression_set` alone routes through `buildExpressionImageChecklist` (`expression-checklist.ts`).
- All other deliverable types resolve checklists via `resolveTaskQcMetadata` (`task-qc-registry.ts`) and dedicated builders (design, reference view, costume, prop, location, scene key).
- Tests: `tests/unit/task-specific-qc.test.ts` asserts costume/design checklists omit `requested_expression_present`.

---

## 2. Active generation → QC → repair graph

```
Workflow (run.ts) → persistResponse → buildImageChecklist (checklist-v2.ts)
  → task-specific semantic rows + technical-v2 CPU checks
  → createWorkflowVisionReviewer (when authorized)
  → assessStoredImage (enforce.ts) → qc.json + qc-evaluations/
  → failure-classification + repair-prompt → controlledRepairStep (max 3 attempts)
```

| Deliverable type | Task type | Checklist version | Skill (operator) |
| --- | --- | --- | --- |
| `character_design` | `character_design` | `character_design_v1` | `plugin/eros/skills/character-design/SKILL.md` |
| `character_reference_sheet` | `character_reference_view` | `reference_view_v1` | `plugin/eros/skills/reference-sheets/SKILL.md` |
| `expression_set` | `character_expression` | `v2_simple` | `plugin/eros/skills/expressions/SKILL.md` |
| `costume_reference` | `character_costume` | `costume_v1` | `plugin/eros/skills/costumes/SKILL.md` |
| `prop_reference` | `prop` | `prop_v1` | `plugin/eros/skills/props/SKILL.md` |
| `location_design` | `location` | `location_v1` | `plugin/eros/skills/locations-and-scene-keys/SKILL.md` |
| `scene_key` | `scene_key` | `scene_key_v1` | `plugin/eros/skills/locations-and-scene-keys/SKILL.md` |
| (all) | — | — | `plugin/eros/skills/qc-judgement/SKILL.md`, `plugin/eros/skills/image-qa/SKILL.md` |

**Authoritative code** overrides skill prose; skills were updated to reference the registry and versions.

---

## 3. Dynamic checklist selection

- Entry: `buildImageChecklist` in `checklist-v2.ts`.
- Metadata on write: `resolveTaskQcMetadata` → `checklistVersion` + `taskType` on new `qc.json` (`enforce.ts`).
- Dynamic fields come from World Bible + task metadata (`referenceView`, `expressionId`, `entityCode`, `shotCode`), not from the generation prompt alone.

### Semantic item summary

| Task | Mandatory semantic items (indicative) |
| --- | --- |
| Design | `character_identity`, `age_general_appearance`, `face_skin_hair_body`, `identifying_marks_own_side`, optional `film_style` |
| Reference view | `requested_view_match`, `character_identity`, `appearance_proportions` (+ view adjustments in `reference-view-checklist.ts`) |
| Expression | `character_identity`, `requested_expression_present` only |
| Costume | `costume_story_day`, `costume_fabric_colour_garments`, `costume_character_identity` |
| Prop | `prop_object_design`, `prop_shape_material_colour`, optional `prop_scale_cues` |
| Location | `location_layout`, `location_time_of_day_lighting`, `location_palette_continuity` |
| Scene key | `scene_key_*` rows; character/prop presence conditional on shot |

---

## 4. G1-only human gate (`lookDevApprovalGate: "g1_only"`)

**Fixture:** `fixtures/the-last-letter/project.json`

| Mechanism | Behavior |
| --- | --- |
| `lookDevAssetAccepted` | QC pass (and reference gate for sheets); no per-image Studio approval |
| `selectedDesign(..., project)` | Newest QC-pass design; prefers Studio hash-bound approval when present |
| `sheetStartBlock(..., project)` | QC-pass design may start reference sheets without Studio selection |
| `advancePipeline` | Skips per-view Studio wait when `g1_only`; calls `recordLookDevG1IfReady` after scene keys when continuing past expressions |
| `summarizeLookDevPackage` | Full look-dev asset enumeration before G1 lock (`lookdev-package.ts`) |
| Studio / `per_asset` projects | Unchanged: hash-bound Studio approval still required |

**Limitation (explicit):** `recordLastLetterG1IfReady` in `gates.ts` still records reference-view ids until `recordLookDevG1IfReady` runs with a complete package under `g1_only`. Intermediate Studio approve hooks on Last Letter may still write partial G1 until the full package QC-passes.

---

## 5. Human approval gates removed vs preserved

- **Removed for Last Letter (`g1_only`):** per-image Studio approval as a prerequisite for `lookDevAssetAccepted`, design selection for pipeline advance, reference sheet start (QC pass suffices).
- **Preserved:** G1 hash-bound lock; historical approval records; creative acceptance rules; `needs_person` blocks package completion; downstream production after G1 per existing architecture.

---

## 6. Historical compatibility

- `v1_detailed` and `v2_simple` expression batches and `qc.json` on disk unchanged.
- New evaluations stamp `checklistVersion` / `taskType`; old reports without those fields remain valid.
- `detectExpressionChecklistVersion` still distinguishes legacy expression rows.

---

## 7. Tests

**Full suite:** `npm test` → **267 passed, 0 failed** (includes `tests/unit/task-specific-qc.test.ts`).

**No paid provider calls** in this implementation pass (no new generation, vision batch, repair execution, or G1 mutation on production Last Letter outputs).

---

## 8. Readiness for next end-to-end example

Pipeline is prepared for: design → QC → references → expressions → costumes → props → locations → scene keys → bounded repair → G1 package summary. Await separate **cost/budget preflight** and authorization before any paid vision or generation on a new example.