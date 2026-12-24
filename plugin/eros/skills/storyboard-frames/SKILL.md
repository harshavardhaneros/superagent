---
name: storyboard-frames
description: Draw one storyboard frame for each shot that the shot list (written by `shot-planner` from the script) marks needsImage (text in frame, match cut, exact composition, hero shot), built from the accepted reference views, looks, props and scene key, then judged by qc-reviewer against the shot card. Use after look development (step 3) and, in production, after G1. Do not use for shots the plan leaves to video, or for keyframes.
---

# storyboard-frames

Harsha doc step 7 and WP4. The shot list (planned by this plugin from the script and hand-off) says which shots get a frame and why. Every other shot goes to video straight from the references. The frame is the composition target for Charith's video unit and a picture for the G2 screen.

## Trigger

- A shot in the project's shot list has `needsImage: true` and a `storyboardReason`.
- The shot list has passed shot-list QC (`validateShotList`, see the `shot-list` skill).
- Every picture the shot needs is accepted: each person's reference views and look, each prop, and the scene key. In production, G1 is locked. Before G1 the runner still draws the frame and marks it "pre-G1 trial".

## Steps

1. Read the shot card. Copy shot size, angle, lens, composition, screen positions, eyeline, action, `textInFrame` and `matchCutWith` exactly. Do not add coverage or change the moment.
   **Before attempt 1, check the card against its set.** Open the accepted scene key (Read the image) and the card side by side. Can this camera, in this room, show what the card asks? (A door the key shows shut cannot be open; a tree across the same rails cannot be seen "side-on"; a hand the script never names must not be named.) Does the key have the scene's light ("almost black" must look almost black)? Does every object the set shows look like its prop picture? A card fault goes to `shot-planner` (level 3); a set fault is a revision of the accepted picture (`revise.ts`). Both are free; an attempt is not.
2. Collect references (`shotSources`), at most 8 in total (`MAX_SHOT_REFERENCES`; past that the model loses the place):
   - **Wide and medium shots: the scene key is Image 1, "THE SET".** The frame is that exact place with people and props added; it is never redrawn from text (ViMax keeps rooms consistent the same way). A close shot sends the scene key last, for light, colour and materials only.
   - One face view per person (front), a second only while the budget allows; never more than 2.
   - One accepted look per person, each named prop (labelled "how it looks, not where it is"), and for a match cut the accepted frame it matches.
3. Build recipe `storyboard_frame` (`buildStoryboardPrompt` with `storyboardBrief`). It says:
   - framing first, then the set: "the place is exactly <location> as in the scene key", the hand-off floor plan's fixed features, and the card's `cameraFacing`;
   - who is in frame, with age, look and per-shot state (soaked, hurt wrist), and exactly how many people;
   - **where every prop is in this instant** (`propPlacements`, or the prop's `home` for set dressing): "on its hook on the inside wall right of the door", "in Tara's own left hand";
   - each prop's story state ("red glass cracked from SC005"), the scene's light, the period and country, and the only words allowed on screen.
4. Generate with Nano Banana at the project's scene ratio.
5. `qc-reviewer` judges the frame on its own packet: task `storyboard_frame`, checklist `storyboard_v1`, rules in `qc-judgement/references/tasks/storyboard_frame.md`. The packet never contains the prompt.
6. On `fail` or `fix`, the repair loop retries; the next prompt starts with the QC reviewer's numbered FIX FIRST list. A local defect is fixed as an edit of the failed picture, so what passed stays. **Budget: 4 attempts per card, across all runs** (`EROS_MAX_ATTEMPTS_PER_IMAGE`, `attempt-budget.json`): 3 automatic, plus 1 after a prompt note. Nothing resets it: not a prompt note, not a rewritten card, not a replaced set. At the cap nothing new is drawn and a person decides at G1.
   - **Right but for the light:** when only light (and small placement) rows fail and who, what they wear, the set and the framing pass, the next attempt is a **relight edit** of that picture: a short prompt, the scene key and the picture only (`relightable`, `relightPrompt`).
   - **One-source scenes** ("almost black, lit only by the flame"): Nano Banana keeps a fill light on people. A picture that then fails on light alone is given the **low-key grade** (`image/low-key-grade.ts`): darkened by distance from the source it finds, lit areas in the source's colour. No generation, no attempt; the graded picture is its own asset (model `low_key_grade`) and goes through the same QC.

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
| The room changes between frames (dark varnished walls against the whitewashed cabin) | The scene key was the 11th of 11 references and the prompt never described the room | Scene key first as THE SET, at most 8 references, the floor plan in the prompt; QC row `storyboard_set_continuity` (must pass) compares with the key (built in) |
| A prop is in the wrong place (the lantern hung outside the cabin in the last shot) | The card never said where it is | `propPlacements` on every drawn card, `home` for set dressing in `propPlan`; the props row checks the place (built in) |
| A frame fails because a bare foot, a whistle or a dent is out of frame or tiny | QC answered not_visible for a detail the framing cannot show | Costume and prop rows judge only what the framing shows: out of frame, hidden or too small is a pass (built in) |
| The card fights the accepted set (an open door where the scene key's door is shut; "side-on" with a tree across the same rails) | The card was written without looking at the scene key | `shot-planner` rewrites the card to the scene key's geometry (level 3) |
| A medium shot comes back as wide as the scene key | The key, sent first as the set, also set the framing | Its purpose line says "the camera is closer: frame it as the card says" for anything tighter than wide (built in) |
| A cabin frame keeps failing on the lantern however the prompt is written | The set (location design, scene key) was drawn with a made-up lamp; the frame got two pictures that disagree | Set dressing (`staging: set_dressing`, home `LOC_X: …`) is sent to the location design and every scene key and checked there (`set_dressing_matches_props`). An already accepted set with a wrong object is **revised**, not redrawn: `scripts/production/revise.ts --asset <id> --change "…" --reason "…"`, then run its stage with `--only`; frames already drawn in it stay consistent (built in) |
| Attempt 2 repeats attempt 1's mistake | The correction was evidence prose at the end of a long prompt | QC writes a `repair` sentence per failed must-pass row; attempt 2 starts with that numbered FIX FIRST list (built in) |
| A big object comes back as a toy or diorama (fallen tree on a grey tabletop) | It was pictured as a tabletop prop | `staging: set_piece` in `propPlan`: pictured full size in its place; `prop_only_the_object` (must pass) fails added buildings, signs or place names |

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
- **Attempt cap reached (4 per card):** nothing new is drawn; the frame stays failed with its QC evidence, for a person to decide at G1.
- **Shot not in the shot list:** the runner refuses it.

Runner: `scripts/production/run.ts --confirm-paid --fixture fixtures/<PROJECT>/project.json --stage storyboard [--only SH004_02]`.
