# Task: prop (`prop_v1`)

Read `world_bible_qc.prop` and the checklist `expected` text **before** judging the image. The expected object is the prop named by `entityCode` / `prop.code` in the packet — never another prop from the project.

**Procedure**

1. **Establish expected object** — prop ID + authoritative description from the packet only.
2. **Object identity** — Does the image depict that object class (cassette player, hospital bed, phone, cupboard, laptop, etc.)? Correct class → identity passes unless a **specified** attribute fails below.
3. **Visual attributes** — Check shape, material, colour, marks, and scale only where the prop card or checklist `expected` actually specifies them. Unspecified attributes → `not_applicable` / do not fail.
4. **Scene consistency** — Isolated prop-design images are **not** scene plates. Do not fail because a prop is “missing from a scene” when the deliverable is a single-object reference.
5. **Evidence** — On every `fail`, cite what the packet required vs what you see. Never compare the image to a **different** object (e.g. never judge a cassette player against “laptop computer” unless the packet prop is the laptop).

**Forbidden**

- Using a generic default object when `world_bible_qc.prop` is present.
- Failing a correct object because it is not some other prop’s requirement.
- Passing a clearly wrong object because it “looks cinematic.”

## Lettering on props (same rule as storyboard frames)

- Text the prop card asks for must be readable and spelled exactly.
- **Pseudo-lettering fails** `no_unwanted_text` and `prop_story_consistency`: glyphs that look like script but form no real words, for example on a truck's painted header board, a shop sign or a label. Decorative patterns, stripes and folk art without letters are fine.
- Printed matter whose words the card does not give (a notice, a letter): lines of print too small or blurred to read pass. Large lettering that looks like words but is not fails.
- A small, angled number plate is fine. A plate that is readable must be a plausible format for the story's state and year (for example "MH" for Maharashtra).

Why: a prop picture is copied into every storyboard frame and keyframe that uses it. Lettering that passes here fails there (PRJ_1147 `PROP_PASSING_TRUCK`, storyboard `SH004_03`).

## States

A prop card may list `sceneStates` (cracked from SC005 on, torn off in SC007). The prop picture shows the normal state. A picture showing one of those states fails `prop_story_consistency`.
