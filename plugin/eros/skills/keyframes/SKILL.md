---
name: keyframes
description: Make the opening, middle or ending still of a shot that Charith's generation strategy asks for, from the shot's accepted reference views, looks, props and scene key (plus its storyboard frame when one exists), or a FRAME_PATCH that edits one defect in a good take frame. Use when a keyframe request arrives for a shot. Never generates video and never picks a video model.
---

# keyframes

Harsha doc D.1 item 7 and WP4: "Keyframes take the look's sheet, the scene key and the shot's first-frame description. Composition follows the shot's framing, lens and eyeline." FRAME_PATCH: "when a video shot keeps failing, take the best frame of a good take, edit it, and use it as the first or last frame of the regeneration."

## Trigger

A keyframe request (`project.keyframes`):
- `shotCode`;
- `position`: `first`, `middle`, `last` or `frame_patch`;
- `requirement`;
- for a patch, `takeFrameAssetId` and `patchInstruction`.

Charith decides which shots need one.

## Steps

1. Find the shot card. A keyframe for a shot that is not in the shot list is refused.
2. Collect references with `shotSources`, the same picker as storyboard frames:
   - accepted views, at most 4 character references;
   - one look per person;
   - the props and the scene key;
   - the accepted storyboard frame, only if the shot has one; it sets the composition.
   A missing storyboard frame is not a blocker.
3. Build the recipe (`buildFirstKeyframePrompt` / middle / last, with the shot): framing guide first, then the requirement, camera, people with their looks, props, light, story, and text.
4. For a patch:
   - Image 1 is the approved take frame;
   - the storyboard frame is attached if one exists;
   - only the named defect changes (`buildFramePatchPrompt`).
5. QC: task `keyframe`, checklist `keyframe_v1`. This is the shot-card rows of a storyboard frame plus `keyframe_requirement`. Rules are in `qc-judgement/references/tasks/keyframe.md`.
6. Repair: at most 3 attempts. A framing failure never re-attaches the failed picture.

## Rules

- One still frame. No motion blur trails, no text except what the shot allows.
- A patch keeps everything else of the take frame: face, costume, side, light.
- Keyframes go to Charith and Studio with an asset reference, never a raw link.

## Example

A `first` keyframe for `SH004_02` with the requirement "Young Ananya already turned towards Rohan, mid-shout":
- references: the 2 views of each person, both looks, the backpack, the SC004 key, and the SH004_02 storyboard frame;
- QC adds the requirement row to the shot rows.

## Failure

- Scene key not accepted: blocked.
- Missing accepted view, look or prop: blocked, with the code named.
- A patch without a take frame or instruction, or with an unapproved take frame: refused.
- Lost provider response: not resent.
