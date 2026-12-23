# Task: keyframe (`keyframe_v1`)

A keyframe is the opening, middle or ending still of one shot. The video model starts on it, passes through it, or ends on it (Harsha doc step 7, WP4). A frame patch is a good take frame edited to fix one defect. The target's `entityCode` is the **shot code**, and its view is the position (`first`, `middle`, `last`, `frame_patch`).

It is built from the accepted reference views, looks, props and scene key of the shot. When the shot has an accepted storyboard frame, that frame is attached too, with the label `storyboard`, and it sets the composition.

**Binding.** This is the same as `storyboard_frame`. Every code on the shot card belongs to this target. Reference labels read `reference:<ENTITY_CODE>:<view or type>:<asset id>`. Compare each person only with that person's own pictures.

**Procedure**

1. **Requirement (`keyframe_requirement`).** The frame shows what the strategy row asks for at this point of the shot (for example "Ananya already holding the phone to her ear"). Showing a different moment is a fail.
2. **Shot-card rows.** These are the same rows and rules as `storyboard_frame.md`:
   - shot size, composition, screen positions, action, eyeline (advisory), people count;
   - `identity_<CODE>` and `costume_<CODE>` for each person;
   - props, scene light, text, story.
3. **Storyboard.** When a storyboard frame is attached, the composition must keep its camera height, the side each person is on, and the frame geometry.
4. **Frame patch.** Only the defect named in the patch instruction may change. Anything else that changes from the take frame (face, costume, side, light) is a fail.

**Never**

- Require a storyboard frame. Most shots have none (WP4).
- Judge motion. A keyframe is one still.
- Use the margin and corner text measurements as a verdict. `storyboard_text` decides.
