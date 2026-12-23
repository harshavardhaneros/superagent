# QC checklist baseline and World Bible mapping

**Date:** 2026-12-21  
**Canonical source:** `apps/production/src/qc/` (`buildImageChecklist`, `task-qc-registry.ts`, per-stage builders)  
**Contract:** `packages/contracts/src/schemas.ts` (`projectFixtureSchema`) — there is no separate `world.ts`.

## Baseline table (implemented stages)

| Stage | Checklist ID | Semantic items | What each checks | World Bible fields | Problems identified |
|-------|--------------|----------------|------------------|-------------------|-------------------|
| Character design | `character_design_v2_simple` | `character_traits_and_marks`, `character_design_consistency` | Bible traits/marks when visible; coherent identity vs card | `characters[]` card (age, presentation, appearance, marks, hair, eyes, skin, build) | Items are bible-informed but fixed IDs; packet lacked rich `world_bible_qc` until 2026-12-21 |
| Reference view | `reference_view_v2_simple` | `requested_view_match`, `character_identity` | Head yaw vs `view`; identity vs approved design | `characters[]`, asset `view`, approved design ref | Correct separation; Opus strict on profile vs 3q (intended) |
| Expression | `v2_simple` | `character_identity`, `requested_expression_present` | Identity + assigned emotion only | `characters[]`, `expressions[]` row for id | **Verifier bug:** `recordIndependentQcVerdict` used different refs than packet → false fails (fixed 2026-12-21) |
| Costume | `costume_v1` | `costume_story_day`, `costume_fabric_colour_garments`, `costume_character_identity` | Look garments/colours/identity | `costumes[]`, scene `costumeCodes` | Not scoped to “this scene only” in item text beyond story_day |
| Prop | `prop_v1` | `prop_object_design`, `prop_shape_material_colour`, `prop_scale_cues` | Object bible + markings | `props[]` | Marking exactness (e.g. `17`) in distinguishingDetails |
| Location | `location_v1` | `location_layout`, `location_time_of_day_lighting`, `location_palette_continuity` | Place + light + palette | `locations[]`, scene lighting fields | Time-of-day often from scene, not always wired to asset |
| Scene key | `scene_key_v1` | `scene_key_location`, `scene_key_time_lighting`, `scene_key_palette`, `scene_key_character_presence`, `scene_key_prop_presence`, `scene_key_composition` | Shot continuity bundle | `scenes[]`, `shots[]` | Many rows; still static IDs |
| Storyboard / keyframe / frame patch | `generic_stills_v1` (+ shot rows) | `shot_composition`, `framing`, `camera_angle`, … | Shot card geometry / continuity | `shots[]`, `keyframes[]` | Video-era density; stills use subset |

Universal **technical** items (all stages): `image_readable`, `aspect_ratio`, `not_blank`, `no_unwanted_text`, `no_watermark`, `colour_match` (only when approved scene key ref attached).

## Production batch runtime checklists (25 TLL assets)

All live JSONs under `tll_production_full_reqc_2026-12-18_live` record `checklistVersion` from `resolveTaskQcMetadata` (e.g. `character_design_v2_simple`, `reference_view_v2_simple`, `v2_simple`). Dry-manifest label `character_design_opus_reqc_v1` in logs is cosmetic only.

## World Bible → packet (after 2026-12-21)

`get_qc_packet` now includes:

- `world_bible` — legacy card slice (`worldBibleFactsForAsset`)
- `world_bible_qc` — `worldBibleQcContext()` stage requirements, evaluation dimensions, scene/costume/prop slices

Checklist **IDs unchanged** in this pass (baseline preserved); dynamic context is additive for Claude.

## Reference ZIP comparison (concise)

| Topic | v2multi (`superagent-v2multi-main.zip`) | Ours (`apps/production/src`) |
|-------|----------------------------------------|------------------------------|
| QC skill | `qc-judgement/SKILL.md` task tables + view definitions | Aligned; extended with `world_bible_qc` usage |
| Packet | World + checklist + pictures | Same + `world_bible_qc` builder |
| Repair | Worker ladder, paid QC after repair | `repair-policy.ts` max 3 attempts, `targetedRegenOnly`, ref-sheet focused |
| G1 | Human gate | `g1.json`, `lookDevApprovalGate`, `recordLookDevG1IfReady` (human only) |