---
name: shot-list
description: Write or check a film's shot list and storyboard plan from the script, the breakdown and the world hand-off (Harsha doc step 6), then run shot-list QC before any storyboard frame is drawn. The hand-off carries no shot list, so this plugin plans every shot. Use after a hand-off arrives or when the story changes. Not for drawing frames.
---

# shot-list

Step 6 ("Shot planning, camera, storyboard plan"). The hand-off brings the script, the breakdown ("what is what": cast, props and who holds them, screen texts, state changes) and the world bible (looks, sets with floor plans, light), but **no shot list**. The plugin writes the shot list and the storyboard plan from the story, in enough detail that every frame can be drawn without guessing.

## Trigger

- A hand-off arrived and `fixtures/<PROJECT>/shotlist.json` is missing.
- The script, breakdown or world bible changed.
- A storyboard frame failed because its card was wrong (level 3 of the `prompt-image` fix path).

## Steps

1. Print the planning brief: `node --experimental-strip-types scripts/production/plan-context.ts --project <ID> --handoff <world_handoff.json> --breakdown-scenes <01_breakdown/scenes>`. Read it next to the script.
2. Write the **prop plan** (`propPlan` in `shotlist.json`), one row per prop:
   - `hand`: carried or worn; it is always in a named hand ("in Tara's own left hand").
   - `set_dressing`: belongs to a set and stays at its `home` until a hand moves it ("LOC_SIGNAL_CABIN: on its iron hook on the inside wall just right of the platform door").
   - `set_piece`: too big to carry (a fallen tree, a train, a cart). Its picture is taken full size in its place, never as a tabletop object.
3. Write the shots, scene by scene, in story order. Each shot gives:
   - `code` (`SH<scene>_<nn>`), `sceneCode`, `locationCode` (the scene's location or an intercut location);
   - shot size, angle, lens and camera move; `cameraFacing`: which way the camera looks inside the set's floor plan, and what that puts screen-left and screen-right;
   - `composition`: a stand-alone description of the still: where each person stands and faces, what is in the foreground, where each object is;
   - `screenPosition` (every person with a side), `eyeline`, `action` (one instant) and a duration;
   - `characterCodes` with matching `costumeCodes` (the scene's look) and `propCodes` (only the scene's props);
   - `propPlacements`: `"PROP_CODE: where"` for every prop of the shot;
   - `characterStates` carried forward from the script (soaked, mud, a hurt wrist, a bandage from a given scene on);
   - `extras` for crowds and unnamed figures; optional `dialogue`, `focus` and `sourceNotes` (the script line).
4. Mark `needsImage: true` only for WP4's four kinds, with a `storyboardReason`, about a third of the shots:
   - `text_in_frame`, with the exact words in `textInFrame` (every drawn `[[TEXT]]` of the script; a title card is an edit graphic, not a frame);
   - `match_cut`, with the shot it matches in `matchCutWith`;
   - `exact_composition`;
   - `hero_shot`.
5. Check every card against its script line: who looks where, who holds what in which hand, which way someone faces ("not turning around" means she has not turned yet), what is whole or broken at that moment, what must be visible (`[[MUST]]`).
6. List what the script does not settle under `openQuestionsForRishi`.
7. Rebuild the fixture: `node --experimental-strip-types scripts/production/build-fixture.ts --project <ID> --handoff <world_handoff.json> --script <script.fountain> --breakdown-scenes <01_breakdown/scenes>`. The build runs shot-list QC and refuses to write a failing shot list.

## Writing cards the image model can follow

- **Every word of a card is a must-pass check.** Write what the script and continuity require, and nothing more. Never name a hand, a side, a distance or a pose the script does not give (an invented "own right hand" failed a correct insert); never put a light into a card that contradicts the scene's light ("a warm pool of lamplight" in a cold blue night scene came back all warm).
- Write the card to the accepted scene key's geometry: if the key shows the door shut, the card cannot ask for it open; a view the key's camera cannot give (side-on across a track with a tree across the same rails) cannot be drawn as one still.
- Write each card so it stands alone (ViMax rule): say where every visible element is in the frame and which way each person faces. Never "as before".
- The first shot of a scene is its widest; later shots keep that camera direction unless the card says otherwise.
- `composition` is concrete geometry: what is in the foreground, where each person stands, and how large things are. Not "a truck passes between camera and the siblings", but "behind them a truck drives past from screen-right; its headlights throw a white beam across their faces".
- `focus` (optional) holds depth of field ("the photograph sharp; Ananya behind it soft"). Keep it out of `composition`.
- `extras` lists the unnamed people the action needs (a motorcycle rider, a truck driver) so people-count QC expects them. A crowd card (`group: true`, e.g. `PASSENGERS`) goes here as `"PASSENGERS: about 15 waving from the train windows"`; the frame prompt adds the crowd's look for that scene. Never put a crowd in `characterCodes`.
- An unseen character (`appears: "unseen"`, a radio voice) is never in `characterCodes`; their line goes in `dialogue`.
- Read the breakdown's per-scene files (`01_breakdown/scenes/SC00N.json`): the script's own `[[CAMERA]]`, `[[BLOCKING]]`, `[[LENS]]` and `[[TEXT]]` notes are the writer's shot intent. Follow them.
- `textInFrame` holds the exact words only when the words are the reason for the frame.
- Check the physics of every light the card names. Headlights light only what is in front of the vehicle, and a lamp lights the side of a face turned towards it. QC fails an impossible card, correctly (PRJ_1147 `SH004_03`: a truck behind the siblings cannot light their faces).
- A still frame cannot show motion blur on request. Show motion through its traces: spray, light streaks, a turned head.

## Shot-list QC (server rules, `src/look/shot-list.ts`)

These are errors and block storyboard frames:
- unique shot codes; every scene has at least one shot;
- the scene exists, and the location is the scene's location;
- every person is on screen in that scene;
- one look per person, and each look belongs to that person and is the scene's look;
- every prop is a prop of the scene;
- a multi-person shot places every person and names a side;
- a marked shot has a reason; a text shot has the exact words; a match cut names an existing shot;
- a drawn frame says where every prop is (`propPlacements`, or set dressing at its home);
- a placement names one of the shot's props; a `set_dressing` or `set_piece` prop has a `home`;
- every drawn `[[TEXT]]` of the script has a `text_in_frame` shot with those words (checked by `build-fixture`).

These are warnings:
- more than half the shots storyboarded;
- a reason on an unmarked shot; text on a shot that is not a text shot;
- a drawn frame in a set with a floor plan but no `cameraFacing`;
- a prop without a staging, or one that looks too big to carry but is not a `set_piece`.

## Rules

- Never add a person, look, prop or place the world bible does not have for that scene. If the script needs one, it is an open question for Rishi.
- Screen sides are the viewer's. Own-side marks and props in hand use the character's own side.
- Do not invent dialogue. Quote the brief or leave it out.

## Example

`fixtures/PRJ_THE_LAST_SIGNAL/shotlist.json` (v2): 29 shots, 11 frames, 124 s for a 2-minute script. The lantern is `set_dressing` with its home on the hook beside the cabin door; every shot that carries it names the hand. The fallen tree and the train are `set_piece`s.

PRJ_1147 (`fixtures/<PROJECT>/shotlist.json`) has 27 shots and 11 frames:
- text in frame: the phone at 11:46 PM;
- match cuts: the SC004/SC009 bridge, and the SC001/SC012 desk;
- exact compositions: the door, the drawer, the truck lights, the case file, the corridor glass;
- hero shots: the photograph, the "Stay out of my life!" two-shot, the river reveal.

## Failure

- **Shot-list QC errors:** fix the shot list. No frame is drawn.
- **SC009 spans the bridge and the hospital but has one location:** do not shoot the hospital half. List it as an open question for Rishi.
- **A frame keeps failing on something the card asked for that cannot be drawn:** rewrite the card and retire its prompt notes. The rewrite gets no new attempts (4 per picture, for good), so catch these before attempt 1.
