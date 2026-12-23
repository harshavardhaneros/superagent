# Task: character_costume (`costume_v1`)

The expected costume is the one named by the target's own `entityCode` (for example `DOCTOR_LOOK_01`). It is in `world_bible_qc.costume` and the checklist `expected` text. Judge the image against that look only.

**Procedure**

1. **Confirm the binding.** `world_bible_qc.costume.code` and every costume row's `source` must name the target's own costume code. The character row must name that costume's `characterCode`. If any row names a different look or character, stop. See "Packet binding" in `SKILL.md`.
2. **Story-day look (`costume_story_day`).** Ask whether this is the specified look for the specified era/story day: the garment class and its role. For example, a doctor's coat over a shirt for a doctor look, or a saree for a saree look. The correct garment class with harmless rendering variation passes.
3. **Fabric, colour and garments (`costume_fabric_colour_garments`).** Check only the attributes the card actually states: colour, fabric, layering, named accessories (stethoscope, ID badge, bag). Crease level, exact shade within the named colour family, and unspecified shoes or belts are not fails. "As described in costume line" adds no extra requirement.
4. **Identity (`costume_character_identity`).** Compare the wearer's face and build with the approved identity references. A small face in a full-body frame lowers confidence. It is not a fail on its own.

**Fail only when** a garment the card specifies is clearly absent or replaced by a different garment class, or a specified colour is clearly wrong, or the wearer is clearly a different person. Name the exact card phrase and what is seen instead.

**Never**

- Judge a costume against another character's look, or against the project's first/default costume.
- Fail a costume for garments the card does not mention.
- Use the costume's era note as a reason to fail modern-looking but unspecified items. Fail only on a stated anachronism.


## A different garment is a fail, not `not_visible`

If you can see the garment well enough to say what it is, and it is a different garment from the bible's (a T-shirt or crew-neck top where a kurta is required, trousers where jeans are required), answer `fail` and say what you see. Use `not_visible` only when the garment itself is hidden. A detail that cannot be seen (a side slit hidden by the hands) does not make a visibly wrong garment `not_visible`.
