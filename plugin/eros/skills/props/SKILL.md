---
name: props
description: Make one reference picture per key prop from its world-bible card, with material, colour, wear, any printed text, and a scale cue, set in the story's country and year. Use after every costume passes QC. Not for props in a person's hand in a particular shot (that is a storyboard frame or keyframe).
---

# props

Harsha doc D.1 item 4: "Key props, with scale and the details continuity depends on."

## Trigger

Every costume of the project has passed QC (`costumeReady`), and a prop card exists.

## Steps

1. Read the prop card: description, material, colour, wear, scale cue, owner, scenes.
2. Add the story context (`propStoryContext`):
   - the country, for example "India, not American or British";
   - the year of the scenes it appears in;
   - for a photograph prop, who is in the photo and their age in that year;
   - for a document or photograph, a text-consistency line that keeps names, dates and crests true to the story.
3. Build recipe `prop_design` (`buildPropPrompt`): one object, 1:1, plain surface, a scale cue. A sheet of views (`prop_reference_sheet`) is made only when asked for.
4. Generate with Nano Banana, then QC: task `prop`, checklist `prop_v1`, plus the must-pass `prop_story_consistency` row. Rules are in `qc-judgement/references/tasks/prop.md`.
5. Repair with targeted corrections, at most 3 attempts.

## Rules

- How a prop is pictured comes from its `staging` in the shot planner's `propPlan`:
  - `hand` and `set_dressing`: one object on a plain light grey surface and backdrop, nothing else;
  - `set_piece` (too big to carry: a fallen tree, a train): a real full-size photograph in its `home`, never a model, miniature or diorama.
  `prop_only_the_object` (must pass) fails any added building, sign, place name, person or lettering.
- Exactly one object, unless the card gives a quantity. No surprise duplicate.
- Text the card asks for (a phone showing 11:46 PM, a police form header) must be readable and correctly spelled. Any other text is a fail.
- People in a photograph prop have the ages the story gives in the year the photo was taken.

## Example

`PROP_WITNESS_STATEMENT` must read as a 2011 Mumbai Police statement naming Rohan, not a UK form dated 2023. The first audit passed the UK form; story context made QC catch it.

## Failure

- A costume has not passed: blocked.
- A prop fails at the cap: locations stay blocked (`propsReady`).
- A card fact is TBD: that row is not checkable, and nothing is invented for it.
