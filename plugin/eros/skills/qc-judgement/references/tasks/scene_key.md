# Task: scene_key (`scene_key_v1`)

A scene key is the approved look of one scene (for example `SC007`): the room, the light and the palette at that time of day. It is made from the approved location design and shows **nobody**. The scene card's cast and props are for later shots, not for the scene key.

**Procedure**

1. **Confirm the binding.** The scene row must cite the target's own scene code. Location, character, costume and prop rows may only cite codes listed on that scene card. Any other code means the packet is mis-bound. See "Packet binding" in `SKILL.md`.
2. **Location (`scene_key_location`).** The frame depicts the scene's location (`world_bible_qc.location`).
3. **Time and lighting (`scene_key_time_lighting`).** Time of day and light direction match the scene card.
4. **Palette (`scene_key_palette`).** Judge only when checkable, against the scene's colour temperature or approved scene key reference.
5. **Empty set (`scene_key_no_people`).** No person, figure or silhouette anywhere in the frame. A person present is a fail.
6. **Characters and props.** Only when a shot explicitly requires them (the row is then checkable and must-pass). Otherwise their absence is correct.

**Never**

- Require the scene's cast or props in a scene key. It is an empty, lit set.
- Judge the frame shape yourself. Aspect ratio is a server-measured technical row (16:9 for scene keys).

## no_visible_text_or_watermark (must pass)

Look over the whole frame for added lettering: captions, subtitles, logos, signatures, watermarks, UI overlays.
Roof edges, window frames, wires, railings and reflections are not text. The pixel margin/corner
measurements are advisory for this task: if they flag something, look at that area and decide visually.
Set signage counts only when the location or scene card names it.

## scene_key_composition

If an approved location design is attached, compare set and viewpoint with it. If none is attached, judge the
set against the layout text in `expected`. A missing reference picture is never by itself a reason to answer
`not_visible`.


## Practical lights outside the frame (`scene_key_time_lighting`)

The scene key keeps the location design's viewpoint, so a practical named by the bible (ceiling tubes, a corridor light) can sit outside the frame. That is never by itself `not_visible`: judge the light it would cast — its colour, direction and level on the walls, floor and furniture — and pass or fail on that. Answer `not_visible` only when the whole frame is too dark or obscured to judge the lighting at all.
