---
name: costumes
description: Make one costume reference per look (character × story day × age), worn on the character's accepted reference views. Use after the character's reference views pass QC. The costume picture stays separate from the identity sheet. Not for scene-specific damage such as wet or torn clothes in one shot (those are shot states).
---

# costumes

Harsha doc D.1 item 3 and WP2: one costume per story day, worn on the approved face, "always made from the approved sheet as reference, never from text alone".

## Trigger

A costume (look) record exists for a character, and that character's reference views are accepted (`referenceLibraryReady`).

## Steps

1. Read the look:
   - garments, footwear, hair and make-up;
   - accessories with their own side;
   - story day and scenes.
   Split the garments into the base look and scene states (`splitCostumeGarments`). A clause that names a scene code, such as "soaked in SC004", is a state for that scene's frames, not part of the costume reference.
2. Attach the character's accepted views. Each reference says "keep this identity; the costume is a separate story-day look".
3. Build recipe `costume_design` (`buildCostumePrompt`): full body, neutral background, the garments named in order.
4. Generate with Nano Banana, then QC: task `character_costume`, checklist `costume_v1`, rules in `qc-judgement/references/tasks/character_costume.md`.
5. Repair with targeted corrections, at most 3 attempts.

## Rules

- Same face, hair, skin and proportions as the views.
- Garment, colour, material and footwear exactly as the look says. A visibly different garment is a **fail**, not `not_visible`.
- A look that is "the same garments as X when dry" shows X's garments. The converter carries them over, so wet and dry stay continuous.
- Period-correct for the story year. India-specific where the story is set in India.

## Example

`ANANYA_YOUNG_LOOK_01` (2011, SC004 and SC009) is a plain casual kurta top, jeans and flat footwear. `ANANYA_YOUNG_OUTFIT_01` (SC007) is the same garments soaked. The soaked look must not show a different top.

## Failure

- Views not accepted: blocked, nothing generated.
- Costume QC fails at the cap: props stay blocked (`costumeReady`), because props come after every costume passes.
- Lost provider response: not resent.
