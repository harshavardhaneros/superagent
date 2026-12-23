# Task: storyboard_frame (`storyboard_v1`)

A storyboard frame is one still for one shot of Rishi's shot list (for example `SH004_02`). It is drawn only for shots the plan marks: text in frame, match cuts, exact compositions and hero shots. It is built from approved pictures: each person's reference views, each person's look (costume), the props and the scene key. Charith uses it as the composition target for the video unit, and Studio shows it on the G2 screen.

**Binding.** The target's `entityCode` is a **shot code**. Several characters, looks and props are correct in one packet: every code on the shot card (`world_bible_qc.requestedDeliverable.shotCode`) belongs to this target. A row is mis-bound only when it cites a code that is **not** on this shot card. Then answer `not_visible` with `PACKET_BINDING_MISMATCH:` as in `SKILL.md`.

**Pictures.** Reference labels read `reference:<ENTITY_CODE>:<view or type>:<asset id>`. Compare each person only with the reference pictures labelled with that person's code. Never compare one character with another character's views.

**Procedure**

1. **Shot size and angle (`storyboard_shot_size`).** Close-up, medium, wide and so on as written. A medium two-shot shown as a wide is a fail. Lens is supporting evidence only.
2. **Composition (`storyboard_composition`).** The arrangement in `expected`: who and what is in foreground and background, the doorway, the glass, the desk.
3. **Screen positions (`storyboard_screen_positions`).** Name the screen side you see for each person and key object, then compare with `expected`. Screen-left and screen-right are the viewer's sides. A swapped pair is a fail.
4. **Action (`storyboard_action`).** The planned instant is visible (the door opening, the truck lights on their faces, the photograph held out). A different moment of the same scene is a fail.
5. **Eyeline (`storyboard_eyeline`, advisory).** Where each person looks. A miss is `fix`, not `fail`.
6. **People count (`storyboard_people_count`).** Exactly the people listed. An extra person, a crowd, or a missing person is a fail. A hand or shoulder named by the composition is not an extra person. A shot with no listed person must show no face.
7. **Identity (`identity_<CODE>`), one row per person.** Same face shape, eyes, hair, skin tone and apparent age as that person's reference views. Small faces in a wide shot are judged on what is readable: hair, build, skin tone, clothing silhouette. Answer `not_visible` only if the person is too small or dark to judge anything.
8. **Look (`costume_<CODE>`), one row per person.** Garments, colours and footwear of that look. A state the shot card names (soaked, wet hair, hospital gown, face partly covered) is expected, not a costume change. A different garment or colour is a fail.
9. **Props (`storyboard_props`).** Each named object visible and matching its prop picture. An object hidden by the composition is `not_visible`, never a pass.
10. **Scene light (`storyboard_scene_light`).** Time of day, key light, practicals, colour and weather of the scene key. Day shown for a night scene, or no rain where rain is required, is a fail.
11. **Text (`storyboard_text`).**
    - If `expected` gives exact words, they must be readable and spelled exactly.
    - Text printed on a prop the row names (a police form's header, a case-file label, a vehicle's number plate, a phone screen) belongs to that object. It passes when it is correctly spelled and fits the story's place and year. It fails when it is misspelled ("MUMSAI POLICE") or contradicts the prop picture or the period.
    - When the shot requires no words, prop text that is too small, blurred or angled to read (a phone screen seen from across a desk) is a pass, not `not_visible`. Readability matters only for the words `expected` requires.
    - Captions, subtitles, watermarks, brand logos (for example a fruit logo on a laptop) and any other added lettering always fail.
    - Set dressing that the shot card does not name, such as a blank board or a clock face, is not text.
11b. **Focus (`storyboard_focus`, note only).** Answer it honestly: pass when the planes are sharp and soft as the card says, fail when everything is sharp. It **never changes the verdict**. Compute the verdict as if the row were absent; a frame whose only failure is focus is `pass`. Depth of field is set by the lens at keyframe and video time.
12. **Story (`storyboard_story_consistency`).** Country, period and ages as in `expected`: for a flashback, period-correct objects (no modern phones in 2011); everyone's apparent age matches their card.
13. **Match cut (`storyboard_match_cut`, advisory).** Only when the matched frame is attached: same camera height and frame geometry.

**Never**

- Fail a frame because it is photographic and not a sketch. The style is a film still.
- Require the whole cast of the scene. Only the shot card's people belong in the frame.
- Judge the frame shape yourself. Aspect ratio is a server-measured technical row.
- Use the margin and corner text measurements as a verdict. They are advisory for film frames; `storyboard_text` decides.
