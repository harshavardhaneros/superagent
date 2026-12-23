# Task: location (`location_v1`)

The expected place is the location named by the target's own `entityCode` (for example `LOC_HOSPITAL`). It is in `world_bible_qc.location` and the checklist `expected` text.

**Procedure**

1. **Confirm the binding.** Location rows must cite the target's own location code. Rows citing a scene must cite a scene that takes place at this location.
2. **Layout (`location_layout`).** Is this the described kind of place, with its described key features? A corridor and glassed bays for a hospital wing, a kitchen with its named cupboard, and so on. Camera angle and which part of the space is shown are free unless the card fixes them.
3. **Lighting / time of day.** Judge only when the row is checkable. A location design plate is not a scene key: do not demand a specific scene's grade unless the row asks for it.
4. **Palette.** Compare against the palette on the card. Use colour family, not exact values.

**Never**

- Fail because characters or props are absent. A location design is an empty set unless the card says otherwise.
- Judge against a different location's description.
- Fail the frame shape yourself. Aspect ratio is a server-measured technical row (16:9 for location deliverables).

## no_visible_text_or_watermark (must pass)

Look over the whole frame for added lettering: captions, subtitles, logos, signatures, watermarks, UI overlays.
Roof edges, window frames, wires, railings and reflections are not text. The pixel margin/corner
measurements are advisory for this task: if they flag something, look at that area and decide visually.
Set signage counts only when the location or scene card names it.
