# EROS — Dynamic World Bible QC stage validation

**Date:** 2026-12-21  
**Context builder:** `worldBibleQcContext()` in `apps/production/src/qc/world-bible-qc-context.ts`  
**MCP / packet:** `getQcPacketForAsset` → `world_bible_qc` (generation prompt **excluded**; reviewer sees requirements + images)

## Stage matrix

| Stage | `deliverableType` | `worldBibleQcContext.stage` | Packet focuses on |
| --- | --- | --- | --- |
| Character design | `character_design` | `character_design` | Identity, marks, World Bible traits |
| Reference views | `character_reference_sheet` | `character_reference_view` | Identity + `requested_view_match` (incl. `profile_left` / `profile_right` for Blue Hour) |
| Expressions | `expression_set` | `character_expression` | Identity + requested expression |
| Costume | `costume_reference` | `character_costume` | Look / story-day clothing from fixture |
| Prop | `prop_reference` | `prop` | Object, quantity, material, markings |
| Location | `location_design` | `location` | Location bible + lighting |
| Scene key | `scene_key` | `scene_key` | Characters, looks, props, location, continuity |
| Storyboard / keyframe / patch | respective types | shot/storyboard stages | Shot action, composition, continuity |

Checklist assembly remains in `buildImageChecklist` + stage adapters (`reference-view-checklist.ts`, `expression-checklist.ts`, etc.). Semantic items are **not** a fixed global list unrelated to category.

## Reference alignment (regression)

Unit test `record-independent-qc-references.test.ts` asserts expression assessment uses the same approved references as the packet.

## Blue Hour reference views

`referenceViewsForProject()` returns five views for `THE_BLUE_HOUR`: front, three_quarter, **profile_left**, **profile_right**, back. `adjustReferenceViewChecks` encodes true-profile expectations so a three-quarter cannot satisfy profile QC.

## Skill

`plugin/eros/skills/qc-judgement/SKILL.md` directs reviewers to MCP `world_bible_qc`.

## Tests run

```bash
npx tsx --test tests/unit/world-bible-qc-context.test.ts \
  tests/unit/record-independent-qc-references.test.ts \
  tests/integration/the-blue-hour-mocked-lookdev.test.ts
```

All passing on 2026-12-21.

## Non-weakening principle

Mandatory items stay mandatory; fixing the reference bug increased checkability without removing identity or expression requirements.