---
name: shot-list
description: Write or check a film's shot list and storyboard plan from the world bible and the script lines (Harsha doc step 6, owned by Rishi's module), then run shot-list QC before any storyboard frame is drawn. Use when a project has no real shot list yet, or when a shot list arrives and must be validated. Not for drawing frames.
---

# shot-list

Step 6 ("Shot planning, camera, storyboard plan") belongs to Rishi. The image module only reads its result (D.5: "Shot list, storyboard plan — Rishi — which frames to draw"). Until Rishi's module produces one, this skill writes a stand-in so storyboard frames can be tested. Mark it as a stand-in, and replace it when the real one arrives.

## Trigger

- A project fixture whose `shots` are placeholders (`SHOT_<scene>`, "Scene key for …"), or no shot list at all.
- A new shot list arrives and must be checked before storyboard frames.

## Steps

1. Read the world bible hand-off. For each scene, note:
   - its on-screen cast and their look codes;
   - its props, location, time of day and era;
   - the script lines quoted in the brief (`Why:` rows).
2. Write 1–4 shots per scene into `fixtures/<PROJECT>/shotlist.json`. Each shot gives:
   - `code` (`SH<scene>_<nn>`), `sceneCode`, `locationCode` (the scene's location);
   - shot size, angle, lens and camera move;
   - a composition sentence;
   - screen positions that place every person with a side;
   - eyeline, the action instant and a duration;
   - `characterCodes` with matching `costumeCodes` (the scene's look for each person) and `propCodes` (only the scene's props);
   - optional `dialogue`, `characterStates` (`CODE: soaked, holding …`) and `sourceNotes` (the quoted lines).
3. Mark `needsImage: true` only for WP4's four kinds, with a `storyboardReason`:
   - `text_in_frame`, with the exact words in `textInFrame`;
   - `match_cut`, with the shot it matches in `matchCutWith`;
   - `exact_composition`;
   - `hero_shot`.
   Keep frames to about a third of the shots. The rest go to video from the references.
4. List what the script does not settle (a scene that spans two locations, on-screen text that is only inferred) under `openQuestionsForRishi`.
5. Rebuild the fixture (`scripts/production/prj-1147-build-fixture.ts` for PRJ_1147). The build runs shot-list QC and refuses to write a failing shot list.

## Writing cards the image model can follow

- `composition` is concrete geometry: what is in the foreground, where each person stands, and how large things are. Not "a truck passes between camera and the siblings", but "behind them a truck drives past from screen-right; its headlights throw a white beam across their faces".
- `focus` (optional) holds depth of field ("the photograph sharp; Ananya behind it soft"). Keep it out of `composition`.
- `extras` lists the unnamed people the action needs (a motorcycle rider, a truck driver) so people-count QC expects them.
- `textInFrame` holds the exact words only when the words are the reason for the frame.
- Check the physics of every light the card names. Headlights light only what is in front of the vehicle, and a lamp lights the side of a face turned towards it. QC fails an impossible card, correctly (PRJ_1147 `SH004_03`: a truck behind the siblings cannot light their faces).
- A still frame cannot show motion blur on request. Show motion through its traces: spray, light streaks, a turned head.

## Shot-list QC (server rules, `src/look/shot-list.ts`)

These are errors and block storyboard frames:
- unique shot codes;
- the scene exists, and the location is the scene's location;
- every person is on screen in that scene;
- one look per person, and each look belongs to that person and is the scene's look;
- every prop is a prop of the scene;
- a multi-person shot places every person and names a side;
- a marked shot has a reason;
- a text shot has the exact words;
- a match cut names an existing shot.

These are warnings:
- a scene with no shot;
- more than half the shots storyboarded;
- a reason on an unmarked shot;
- text on a shot that is not a text shot.

## Rules

- Never add a person, look, prop or place the world bible does not have for that scene. If the script needs one, it is an open question for Rishi.
- Screen sides are the viewer's. Own-side marks and props in hand use the character's own side.
- Do not invent dialogue. Quote the brief or leave it out.

## Example

PRJ_1147 (`fixtures/PRJ_1147_CALL/shotlist.json`) has 27 shots and 11 frames:
- text in frame: the phone at 11:46 PM;
- match cuts: the SC004/SC009 bridge, and the SC001/SC012 desk;
- exact compositions: the door, the drawer, the truck lights, the case file, the corridor glass;
- hero shots: the photograph, the "Stay out of my life!" two-shot, the river reveal.

## Failure

- **Shot-list QC errors:** fix the shot list. No frame is drawn.
- **SC009 spans the bridge and the hospital but has one location:** do not shoot the hospital half. List it as an open question for Rishi.
