# EROS — Full workflow QC audit

**Trace:** `assessStoredImage` → `buildImageChecklist` (`checklist-v2.ts`) + `technicalChecks` (`technical-v2.ts`) → `resolveTaskQcMetadata` (`task-qc-registry.ts`)

## Runtime checklist table

| Stage | deliverableType | Registry version | Semantic items (checkable) | Technical QC | References in packet |
| --- | --- | --- | ---: | --- | --- |
| Character design | `character_design` | `character_design_v2_simple` | 2 | 6 standard (+ colour_match if scene key attached) | Optional identity refs; card facts |
| Reference view | `character_reference_sheet` | `reference_view_v2_simple` | 2 | 6 | Parent design as `character_identity` |
| Expressions (bible) | `expression_set` | `v2_simple` | 2 (`character_identity`, `requested_expression_present`) | 6 | Sheets/design via `expressionIdentityReferenceIds` |
| Expressions (no bible row) | `expression_set` | `v2_simple` | up to 11 legacy-style rows | 6 | If fixture lacks `expressions[]` row — **degraded path** |
| Costume | `costume_reference` / `costume_edit` | `costume_v1` | 3 | 6 | Identity + costume refs |
| Prop | `prop_reference` / `prop_reference_sheet` | `prop_v1` | 3 | 6 | Prop refs |
| Location | `location_design` / `location_reference_sheet` | `location_v1` | 3 | 6 | Location/scene refs |
| Scene key | `scene_key` | `scene_key_v1` | 6 | 6 | Location/scene/identity/prop as applicable |
| Storyboard | `storyboard_frame` | `generic_stills_v1` | 10 composition/continuity | 6 | Scene/identity/prop refs when approved |
| Keyframe first/middle/last | `keyframe_*` | `generic_stills_v1` | 10 | 6 | Storyboard + scene refs |
| FRAME_PATCH | `frame_patch` | `generic_stills_v1` | 10 | 6 | Storyboard base |

**Technical QC items (always separate):** `image_readable`, `aspect_ratio`, `not_blank`, `no_unwanted_text`, `no_watermark`, optional `colour_match`.

## Semantic detail — v2_simple stages

| Item | Stage |
| --- | --- |
| `design_matches_character_brief` | Design |
| `no_major_visual_defects` | Design |
| `requested_view_match` | Reference view |
| `character_identity` | Reference view |
| `character_identity` | Expression (bible path) |
| `requested_expression_present` | Expression (bible path) |

Reference views: `adjustReferenceViewChecks` disables face-only rows on `back` view.

## Enforcement path

1. **Generation:** `persist` → `assessStoredImage` with optional `semanticReviewer` (mock / defer / Opus workflow).
2. **Verdict:** `enforce.ts` — semantic defer → `needs_person` workflow state when required items not judged.
3. **Gates:** `qcQualifies`, `referenceViewGateQualifies`, `ready()` in deliverables — required semantic rows cannot be `fail` / `not_visible`.
4. **Studio:** `recordReviewDecision` — blocks failed/unresolved QC (409).
5. **Opus MCP:** Separate batch path; does not change historical `qc.json` in this audit.

## Gaps

- **No dedicated checklist versions** for `storyboard_frame`, `keyframe_*`, `frame_patch` — uses `generic_stills_v1` fallback in registry.
- **FRAME_PATCH** has no distinct semantic checklist (same generic shot rows).
- **Delivery-error evidence** — `verdict-evidence.ts` rejects reviewer transport wording; tested in unit tests.