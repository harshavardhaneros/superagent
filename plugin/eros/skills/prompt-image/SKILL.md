---
name: prompt-image
description: How every Nano Banana image prompt in EROS is assembled from a recipe and the world-bible records - the formula, how references are named, editing rules, positive wording, text in pictures, light and lens words. Use before writing or changing a recipe in src/prompts/recipes.ts. Not a place for one generic prompt.
---

# prompt-image

Harsha doc D.2: "Prompt formula per model (subject, action, place, composition, style, references and what each is for); editing rules (what changes, what must stay); positive wording; text in pictures; light and lens words." The project uses **Nano Banana (`gemini-nano-banana-3`) for every picture** (decision of 2026-12-22). So there is one formula, and no routing.

## Trigger

You are debugging why a generated picture ignored a fact, writing a prompt note for one failing picture, or (developers only) changing a recipe.

## The formula (in this order)

1. **Framing first** for shot frames (`framingGuide`): what the frame edges cut, and depth of field. With wide references attached, the model copies their framing unless told first.
2. **References, each with its job** (`referenceLines`). For example: "Image 1 is the accepted front view of Ananya (ANANYA): who this person is. Do not copy the pose or background." Every reference names its owner and what it is for. Wide pictures on a close shot are "light and colour only".
3. **Subject and action:** the exact instant, and who is in frame ("Exactly 2 people … Nobody else").
4. **Place and light:** the scene's key, practicals, colour, weather. For scene keys, add "relight completely" and the window line.
5. **Story context** (`prompts/story-context.ts`): the country, the year, the ages in that year, and text consistency.
6. **Text:** the exact allowed words, or the ban (`textLine`).
7. **Style:** the film style vocabulary and forbid list (`styleLine`).

## When a picture keeps failing: four levels, in order

In a production run nobody edits code. Every fix is one of these, and only level 4 changes code.

**Attempt budget: 4 per picture card, across all runs** (`EROS_MAX_ATTEMPTS_PER_IMAGE`, counted in `<project>/attempt-budget.json`). Level 1 uses up to 3; one prompt note (level 2) gets the 4th. A note never resets the budget; a new card (level 3) does. At the cap the runner draws nothing new and the picture goes to a person at G1. Do not ask for more.

1. **Automatic repair (the runner):** up to 3 attempts. Each retry is the original prompt plus a "Targeted correction" built from Opus's failed QC rows. A local defect (a detail, a watermark flag, one object) is fixed as an edit of the failed picture, so everything that passed stays.
2. **Prompt note (the image agent; data):** after 3/3 failures, read the failed rows and the picture, then write one concrete instruction for that picture only:
   ```
   EROS_AGENT=<agent> node --experimental-strip-types scripts/production/prompt-note.ts --project <ID> \
     --target <slot> --note "<what the picture must show, as geometry and visible facts>" \
     --reason "<failed rows, n/3>" --evidence "<QC evidence>"
   ```
   The slot is the id on the results page: `CODE:design`, `CODE:view:<view>`, `CODE:expr:<id>`, or a costume, prop, location, scene or shot code. Notes are saved in `fixtures/<ID>/prompt-notes.json` and read fresh by every run. Then re-run only that picture (`--only <CODE>`). The re-run continues from the card's best earlier attempt as an edit when that attempt's remaining faults are local (a wrong photo inside a frame, a crack too faint), so write the note as "change only this; keep everything else". For a whole-frame fault (light, framing, composition) it draws afresh with the note. A good note:
   - names sizes and distances ("the lantern fills two thirds of the frame height; camera half a metre away");
   - makes a small fact big and visible ("the crack is a bright jagged line across the whole globe");
   - moves text that cannot be read out of view ("the screen is turned toward him");
   - never contradicts the world bible or the shot card. If it would, go to level 3.
3. **Data fix (the owner of that data):** the card itself is wrong or impossible. For example, an action a still cannot show ("the train is leaving"), or a missing extra. `shot-planner` edits `shotlist.json`, `expression-maker` edits `expressions.story.json`, then rebuild the fixture. World-bible facts go back to Rishi.
4. **Recipe change (developers, between runs):** only when the same QC row fails on 3 or more pictures or projects (for example, prop pictures painting the story's setting behind the object). Change `src/prompts/`, add a test, ship it in the plugin. Never during a production run.

One note round per picture fits the budget. If the 4th attempt fails too, stop and report it with the evidence; do not loop.

## Editing and repair rules

- A repair prompt is the original prompt plus a "Targeted correction (attempt n)" that names each failed row, what the picture must show, and what was wrong. Rows that earlier attempts fixed are listed as "keep those right".
- The previous attempt is attached as "keep everything else" for local defects, from the first repair on. A whole-frame failure (light, palette, time, framing, composition, action, set continuity) never re-attaches the failed picture.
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

## Attempt 2 is the fix

Attempt 1 shows what is wrong; attempt 2 must be right. The next prompt starts with `FIX FIRST`: one numbered line per failed must-pass row, written by the QC reviewer as `repair` (stored in `assets/<id>/qc-repairs.json`). Advisory rows and what was already right are left out. A local defect is fixed by editing the failed picture; a whole-frame defect (light, framing, composition, action) is drawn again with the fix list on top.

If attempt 2 still fails on the same row, the prompt is not the problem: look for two attached pictures that disagree (the set and a prop), or a card the set cannot give, and fix that first (`revise.ts` for an accepted set, `shot-planner` for a card).
