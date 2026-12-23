---
name: storyboard-frames
description: Draw one storyboard frame for each shot that Rishi's shot list marks needsImage (text in frame, match cut, exact composition, hero shot), built from the accepted reference views, looks, props and scene key, then judged by qc-reviewer against the shot card. Use after look development (step 3) and, in production, after G1. Do not use for shots the plan leaves to video, or for keyframes.
---

# storyboard-frames

Harsha doc step 7 and WP4. Rishi's shot list says which shots get a frame and why. Every other shot goes to video straight from the references. The frame is the composition target for Charith's video unit and a picture for the G2 screen.

## Trigger

- A shot in the project's shot list has `needsImage: true` and a `storyboardReason`.
- The shot list has passed shot-list QC (`validateShotList`, see the `shot-list` skill).
- Every picture the shot needs is accepted: each person's reference views and look, each prop, and the scene key. In production, G1 is locked. Before G1 the runner still draws the frame and marks it "pre-G1 trial".

## Steps

1. Read the shot card. Copy shot size, angle, lens, composition, screen positions, eyeline, action, `textInFrame` and `matchCutWith` exactly. Do not add coverage or change the moment.
2. Collect references (`shotSources`):
   - Up to 4 character views in total (the Nano Banana limit): front, then three-quarter, split across the people in frame.
   - One accepted look per person.
   - Each named prop.
   - The scene key.
   - For a match cut, the accepted frame of the shot it matches.
   - Each reference says what it is for. References are only for identity, wardrobe, objects and light, never for pose or framing.
3. Build recipe `storyboard_frame` (`buildStoryboardPrompt` with `storyboardBrief`). It says:
   - who is in frame, with age and look, plus the per-shot state (soaked, hospital gown);
   - exactly how many people;
   - the scene's light;
   - the period and country;
   - the only words allowed on screen.
4. Generate with Nano Banana at the project's scene ratio.
5. `qc-reviewer` judges the frame on its own packet: task `storyboard_frame`, checklist `storyboard_v1`, rules in `qc-judgement/references/tasks/storyboard_frame.md`. The packet never contains the prompt.
6. On `fail` or `fix`, the capped repair ladder retries with a targeted correction (3 attempts in total). Then it stops at the cap. Approval stays with a person.

## Rules

- One instant per frame. A photographic film still in the project's style, not a sketch, panel grid or collage.
- Only the shot card's people. Nobody else, no crowd, no reflection of an extra person.
- Required text is spelled exactly. With no `textInFrame`, there is no text at all.
- Screen-left and screen-right are the viewer's sides. A swapped pair fails.
- A flashback frame is period-correct (2011 in PRJ_1147) and everyone has their age in that year.
- A match cut keeps the matched frame's camera height and geometry. Run match cuts after the frames they match.

## When Nano Banana does not follow the card (lessons from PRJ_1147, 11 shots)

Read the failed rows and look at the picture. Fix the cause in the recipe or the shot card (with a test), mark the old attempts superseded, then re-run only that shot.

| Symptom | Cause | Fix |
|---|---|---|
| A close-up or insert comes back as a medium or wide shot | Wide references (the scene key) anchor the framing | Framing guide first in the prompt; for close shots the scene key is "light and colour only" and one view per person (built in) |
| "Out of focus" is ignored | The model renders every plane sharp | Lens wording (wide-open aperture, bokeh) plus a `focus` field on the card; `storyboard_focus` is a note, never the verdict |
| "Passes between camera and…" renders as a parked vehicle | Abstract staging | Rewrite `composition` as concrete geometry: what is in the foreground, where, and how large; keep the story beat |
| Garbled lettering ("Poice", "A.R. Rohmen", truck boards) | The model invents text | Documents: "copy the printed text from the prop picture, add no new lines". Vehicles: patterns, no letters. Fix the prop picture first if the lettering is there |
| A third person QC calls "extra" (rider, driver) | The card forgot someone the action needs | Add them to `extras` |
| Warm frame against a cool scene key | Prop and skin colours dominate a close shot | Close-shot colour-match line; `colour_match` is advisory on close shots, and `storyboard_scene_light` (Opus) decides |
| Night interior shows a bright window | The scene's time is not named for the window | The window line from the scene-key recipe is in every interior light line |

**Never** loosen a must-pass row to make a frame pass. A row can move to a note only when the thing it checks is set at a later stage (focus by the lens). Record the reason in code and in `qc-judgement`.

## Example

`SH004_02`, PRJ_1147, a hero shot:
- Medium two-shot. Young Ananya is screen-left facing right; Rohan is screen-right facing left, soaked, holding the backpack.
- Night rain on the bridge in 2011.
- References: 2 views each, both looks, the backpack and the SC004 scene key.
- QC rows: shot size, composition, screen positions, action, eyeline (advisory), people count, `identity_ANANYA_YOUNG`, `costume_ANANYA_YOUNG`, `identity_ROHAN`, `costume_ROHAN`, props, scene light, text, story.

## Failure

- **Missing accepted reference:** the shot is skipped with the missing code named. Nothing is generated.
- **Shot list fails shot-list QC:** no frame is drawn.
- **Lost provider response:** it is not resent.
- **Attempt cap reached:** the frame stays failed with its QC evidence, for a person to decide.
- **Shot not in the shot list:** the runner refuses it.

Runner: `scripts/production/prj-1147-fresh-grid-run.ts --confirm-paid --stage storyboard [--only SH004_02]`.
