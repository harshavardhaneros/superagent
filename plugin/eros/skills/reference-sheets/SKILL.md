---
name: reference-sheets
description: From the approved concept, make separate front, three-quarter, back, and profile images. Image 1 is the approved concept. Later views also receive the front image. A contact sheet is assembled locally for review.
---

# reference-sheets

From the approved concept, make separate front, three-quarter, back, and profile images. Image 1 is the approved concept. Later views also receive the front image. A contact sheet is assembled locally for review.

The local runner enforces schemas, reference limits, and attempt caps. Follow the recipe version recorded on the asset.

**QC task type:** `character_reference_view` / checklist `reference_view_v2_simple` — `requested_view_match`, `character_identity` (see `qc-judgement` for head-yaw vs gaze and screen-left vs own-left). Marks and face details may be `not_visible` on back/profile; that is not a fail when the view cannot show them.

## Trigger

Use this skill after the canonical character design is QC-qualified (Studio selection still applies on `per_asset` projects; `g1_only` uses automatic QC pass).

## Steps

1. Read the selected design asset and its hash.
2. Ask for front, three-quarter, back, and profile views.
3. Pass that design as Image 1 and say it is the identity reference.
4. Run technical QA, then independent QC. Do not put the generation prompt in the QC packet.
5. Stop at `needs_person` when the repair cap is reached. Do not approve the views.

## Rules

Best-of-N is 3 only for a hero design card. Each sheet view is one image. A mark on the character's own right is screen-left when the face looks at the camera. The sheet states age, a scale cue, height relative to other characters when the fixture has it, own-side marks, and the story-day costume. Text alone is not a reference.

## Example

Mira's selected concept is the only parent of the four views. An unselected option is not attached.

## Failure

If the design is still pending, do not generate the sheet. If the provider response is lost, do not send it again. A QC pass does not select or approve the sheet.
