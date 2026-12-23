---
name: prompt-image
description: How every Nano Banana image prompt in EROS is assembled from a recipe and the world-bible records - the formula, how references are named, editing rules, positive wording, text in pictures, light and lens words. Use before writing or changing a recipe in src/prompts/recipes.ts. Not a place for one generic prompt.
---

# prompt-image

Harsha doc D.2: "Prompt formula per model (subject, action, place, composition, style, references and what each is for); editing rules (what changes, what must stay); positive wording; text in pictures; light and lens words." The project uses **Nano Banana (`gemini-nano-banana-3`) for every picture** (decision of 2026-12-22). So there is one formula, and no routing.

## Trigger

You are adding or changing a recipe, or you are debugging why a generated picture ignored a fact.

## The formula (in this order)

1. **Framing first** for shot frames (`framingGuide`): what the frame edges cut, and depth of field. With wide references attached, the model copies their framing unless told first.
2. **References, each with its job** (`referenceLines`). For example: "Image 1 is the accepted front view of Ananya (ANANYA): who this person is. Do not copy the pose or background." Every reference names its owner and what it is for. Wide pictures on a close shot are "light and colour only".
3. **Subject and action:** the exact instant, and who is in frame ("Exactly 2 people … Nobody else").
4. **Place and light:** the scene's key, practicals, colour, weather. For scene keys, add "relight completely" and the window line.
5. **Story context** (`prompts/story-context.ts`): the country, the year, the ages in that year, and text consistency.
6. **Text:** the exact allowed words, or the ban (`textLine`).
7. **Style:** the film style vocabulary and forbid list (`styleLine`).

## Editing and repair rules

- A repair prompt is the original prompt plus a "Targeted correction (attempt n)" that names each failed row, what the picture must show, and what was wrong. Rows that earlier attempts fixed are listed as "keep those right".
- The previous attempt is attached as "keep everything else" only for local defects. A whole-frame failure (light, palette, time, framing, composition, action) never re-attaches the failed picture.
- `mustChange` and `mustRemain` are stated on every recipe.

## Rules

- Positive wording: say what must be there ("black night outside the window"), not only what must not.
- Never put a placeholder ("As described in costume line", "TBD") into a prompt. Filter it.
- The prompt text is part of the inputs hash, so a changed brief makes the old picture stale.
- The QC packet never contains the prompt.

## Recipes (`src/prompts/recipes.ts`)

`character_face`, `character_full_body`, `character_reference_sheet`, `expression_set`, `costume_design`, `costume_edit`, `prop_design`, `prop_reference_sheet`, `location_design`, `location_reference_sheet`, `scene_key`, `storyboard_frame`, `keyframe_first`, `keyframe_middle`, `keyframe_last`, `frame_patch`.

## Example

`SH001_04` failed three times as a wide shot of Ananya at her desk. The cause was eight wide references and the framing words buried in the middle of the prompt. The fix was to put the framing first, send one view per person, and attach the scene key as "light only".

## Failure

- A reference limit is exceeded (14 in total, 4 character references): the provider refuses, and nothing is sent.
- A safety refusal: report the provider code. Do not reword around a policy.
