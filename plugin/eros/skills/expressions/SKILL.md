---
name: expressions
description: One image per expression named by this character's script. Each image uses the approved character-sheet views. Do not use a fixed emotion list.
---

# expressions

Read the story-driven expression set (`project.expressions`, from `fixtures/<PROJECT>/expressions.story.json`). Keep only the expressions the script needs. Do not add happy, sad, angry, surprised, fearful, or confused unless the fixture names them.

Each request is one expression with the accepted front and three-quarter views as identity references (their neutral expression is not to be copied). The close-up keeps the approved face and changes the expression only. A head tilt is required only when the shot says the head moves. Gaze is not a tilt.

Store every result separately. Resume from the inputs hash. A lost provider response is not retried. QC and human approval stay separate. An unresolved expression does not count as a finished set.

## Trigger

Use this skill only after the character's reference views pass QC (under `g1_only`), or are approved (`per_asset`).

## Steps

1. Read the script lines and keep only the expressions they name.
2. Send each expression as its own image (`EXPRESSION_PORTRAIT_COMPOSITION`, never the neutral portrait line), with the accepted front and three-quarter views as references.
3. Measure the image, then ask qc-reviewer with the picture, references, and the **v2_simple** expression checklist (`character_identity`, `requested_expression_present`, plus CPU technical rows). Judge overall emotion presence — not tears, brow angle, or mouth micro-details.
4. Repair with the capped ladder. Preserve the failed image.
5. Leave approval pending. Do not start costumes.

## Where the expression list comes from

A world hand-off has no expression list. Write `fixtures/<ID>/expressions.story.json` from the script: one `neutral` anchor per on-screen person, plus the faces the story needs, read from the breakdown's `[[MOOD: …]]` notes and the scene text (`01_breakdown/scenes/SC00N.json`). Give each entry `sceneEvidence` quoting the scene. Crowds and unseen voices get none. Rebuild the fixture afterwards.

## Rules

Same identity, age, hair, and own-side marks. Change only the expression and gaze the brief names. A non-neutral expression must not read as neutral. N is 1. The attempt cap is 3. G1 is not locked by this skill.

## Example

PRJ_1147 `VOICE` (present-day Rahul) `compassionate` references his front and three-quarter views only. The first attempts looked neutral and failed `requested_expression_present`; stronger cues in the expression record fixed it.

## Failure

A missing sheet approval stops the set. A lost response is not retried. `not_visible` on a required item is not a pass. Costume generation is out of this skill.
