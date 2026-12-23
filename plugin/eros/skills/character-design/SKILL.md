---
name: character-design
description: Make one character's canonical design - either from the user's uploaded photos of their actor (with consent) or designed from the world-bible card (three options plus Claude's reasoned pick for hero characters, one otherwise). A person confirms at G1. Use when a character has no QC-passed design. Not for reference views, expressions or costumes.
---

# character-design

Harsha doc D.1 item 1 and WP2: "Design → choose (by Claude, with reasons) → sheet views from the chosen design." Best-of-N applies only to hero cards (N = 3); every other character gets N = 1.

## Trigger

A character in the project fixture has no QC-passed `character_design` asset. Variants (`variant of` in the bible, for example a younger self) are designed after their parent and keep the parent's fixed features.

## Two ways in (How Our AI Makes a Movie, step 3)

| The card has… | Path | What happens |
|---|---|---|
| `uploads` and `uploadConsent` | **Your photos** | `runCharacterFromUploads`: the photos are stored as `user_upload` assets (approved by the consent grantor), then recipe `character_from_upload` makes the canonical portrait of exactly that person. QC adds the must-pass `identity_matches_upload`. N = 1, so there are no design options. |
| `uploads` but no consent | refused | Nothing is stored or generated. Ask for consent (who granted it, when). |
| no uploads | **AI designs it** | The steps below. |

Mixing is normal: the user's own lead actor, plus AI-designed extras.

**Upload rules**

- Front-facing photos are sent first. At most 4 are sent.
- Never beautify, age, de-age or blend the face.
- Background, framing and light become the canonical studio portrait. Nothing else changes.
- Every later stage (views, expressions, costumes, storyboard) uses the design made from the upload, exactly as for an AI design.

## Steps (AI-designed)

1. Read the character card: age, presentation, face, eyes, hair, skin, build, height, marks with the character's own side, accessories. Do not add story facts.
2. Decide N (`designCandidateCount`):
   - N = 3 for a hero: `hero: true` on the card, or on screen in 3 or more scenes and not a younger/older variant (`variantOf`, or a code such as ANANYA_YOUNG).
   - N = 1 otherwise.
3. Build recipe `character_face` (`buildCharacterFacePrompt`):
   - one person;
   - a neutral grey studio background;
   - the 3:4 portrait frame.
   Options vary only what the card leaves open (`designOptionsFor`). A different crop is not a different design.
4. Generate with Nano Banana. A current asset with the same inputs hash is reused, not regenerated.
5. QC (`qc-reviewer`): task `character_design`, checklist `character_design_v2_simple`. Rows: `design_matches_character_brief`, `no_major_visual_defects`, plus the technical rows. The expected values come from the card, never from the prompt.
6. Repair: a targeted correction prompt, at most 3 attempts in total. Then stop.
7. Choose (`selectCharacterDesign`):
   - Only the QC-passed options go to a Claude Opus session that can only read the option images and the card.
   - It must return the chosen option and at least 2 reasons, each citing a card fact and what it saw, plus a note per option. A reply that picks an unknown option, or gives fewer reasons, is refused.
   - When only one option passed, it is taken, and that is recorded.
   - The pick is written to `design-selection/<CODE>.json` and `design-freeze.json`. `selectedDesign` uses the freeze for every project.
   - A person confirms the pick at G1, never Claude.

## Rules

- Age reads as the card's age. Marks sit on the character's own side; for a camera-facing portrait, own-left is screen-right.
- No text, no props, no costume detail beyond what the card's default look implies.
- Under `g1_only`, a QC pass lets later stages use the design. Approval stays with G1.

## Example

PRJ_1147 `ANANYA` (34): oval face, strong straight brows, dark brown almond eyes, black shoulder-length hair tied back loosely, warm medium-brown skin, slim. She is on screen in 9 scenes, so she is a hero and gets three options. Claude's pick cites the brows and the tired lines the card names.

## Failure

- A card fact is missing or TBD: that row is not checkable. Say so; do not invent it.
- Safety refusal or lost provider response: stop, and do not resend the lost request.
- Attempt cap reached: the design stays failed with its QC evidence, and the next stages stay blocked for this character.
