---
name: locations-and-scene-keys
description: Make each location's design (one empty viewpoint in neutral light), then one scene key per scene (the same place relit for that scene's time, practicals, colour and weather), with the scene key's colour statistics stored as Charith's grading target. Use after every prop passes QC. Never mix the two recipes, and never put people in either picture.
---

# locations-and-scene-keys

Harsha doc D.1 item 5 and WP3: "From Rishi's floor plan and lighting bible: key direction, practical lights, colour temperature. One scene key per scene; its colour statistics (Lab and colour temperature) are stored for Charith's grading."

## Trigger

- **Location design:** every prop has passed QC (`propsReady`), and the location card has its facts.
- **Scene key:** the scene's location has a QC-passed design.

## Steps

**Location design**

1. Read the card: description, INT/EXT, layout features with where they sit, set dressing, mood. Filter out placeholder architecture text.
2. Add story context (`locationStoryContext`): the country and the period.
3. Build recipe `location_design`: one empty 16:9 view in neutral light, nobody present, no text.
4. QC: task `location`, checklist `location_v1`, plus `location_story_consistency`.

**Scene key**

1. Attach the newest QC-passed location design as Image 1. It is the layout only.
2. Read the scene's lighting row:
   - key direction, practicals, colour temperature and palette;
   - weather;
   - INT or EXT for this scene (an INT/EXT location shows its interior for an interior scene).
3. Build recipe `scene_key` (`buildSceneKeyPrompt`). It must:
   - say "relight completely";
   - give a window line: night means black night, evening means dusk, plus rain streaks;
   - add the scene's story context.
4. QC: task `scene_key`, checklist `scene_key_v1`, plus `scene_story_consistency`. Repair: a lighting failure never re-attaches the failed picture (`wholeFrameFailure`).
5. Store the colour statistics: `scripts/production/scene-key-colour-targets.ts <projectDir>`, and `colour_target` in the hand-off.

## Rules

- Nobody in either picture. The scene's cast and props are for later frames.
- A scene key keeps the location's layout. Only light, colour, time and weather change.
- A practical outside the frame is judged by the light it casts, not by whether it is visible.

## Example

`SC003` (Rohan's bedroom, evening, rain): dusk at a curtained window, a warm lamp with a dusty shade, amber-grey palette, rain on the glass. Earlier runs copied the location design's sunny window three times; the relight line and the "no failed picture on a lighting repair" rule fixed it.

## Failure

- Location facts incomplete: no image is requested, and the missing location is named.
- A scene key fails at the cap: that scene's storyboard frames and keyframes stay blocked.
- Lost provider response: not resent.
