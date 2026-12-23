# Aarav QC fail debug report — 15 December 2026

Scope: the three real character-design images only. No reference views or expressions were generated.

## Short answer

The portraits **do not fail QC because they look bad overall**. They fail because **one required checklist item** — `mark_side` — did not pass on two of three images. Every other required item on those two images **passed**. The independent reviewer (`qc-reviewer`, `gemini-3.5-flash`) reported that **no subtle scar is visible on Aarav’s own-right eyebrow** (screen-left when he faces the camera). That matches the character card. The rules are doing what they are written to do; the issue is **generation did not reliably put the mark in the picture**, amplified by **stored prompts that still use Mira-style wording** from the day of the run.

This is **not** a bug that marks good images as failed for no reason. One design **passed** the same checklist with the same rules.

## How a verdict is decided (rules)

Source: `src/qc/review.ts` `verdictFrom`, `src/qc/enforce.ts` `assessStoredImage`.

1. **Technical checks** (CPU): decode, aspect ratio, not blank, no margin text, no watermark. All three Aarav designs passed.
2. **Semantic checks** (vision): only items with `checkable: true` on the packet. Answers come from `gemini-3.5-flash` via `scripts/aarav-design-qc.ts`. The generation prompt is **forbidden** in the reviewer packet (`assertPromptAbsent`).
3. **Overall verdict**: if **any** item with `mustPass: true` has answer `fail` or `not_visible`, the stored verdict is **`fail`**. One failed required item is enough. Non-required fails become `fix`, not the overall verdict here.

So a “QC fail” on these assets means **at least one must-pass check failed**, not that the whole frame is unusable.

## Design-stage checklist for Aarav

Built with `buildImageChecklist` for `character_design`, no reference images attached (`src/qc/checklist-v2.ts`).

| Item | mustPass | checkable at design stage | Expected visible fact |
| --- | --- | --- | --- |
| image_readable | yes | yes | Decodable PNG |
| aspect_ratio | yes | yes | 3:4 within tolerance |
| not_blank | yes | yes | Not blank |
| no_unwanted_text | yes | yes | No margin text band |
| no_watermark | yes | yes | No corner watermark |
| colour_match | no | no | N/A without scene key |
| identity_matches_reference | no | no | No approved identity attached yet |
| age_appearance | yes | yes | 29 years |
| body_proportions | yes | yes | Lean athletic build |
| skin_tone | yes | yes | Medium warm brown |
| eye_colour | yes | yes | Deep-brown eyes, thick brows |
| hair_style | yes | yes | Short textured black hair, natural side part |
| **mark_side** | **yes** | **yes** | **a small subtle scar on own right eyebrow** |
| view_consistency | no | no | Needs four approved views; not applicable at design pick |

At design stage, **the only mark rule that can fail the verdict is `mark_side`**. Nothing else on the checklist failed on the two QC-fail images.

## Per-image results (stored `qc.json`)

### Part off his own right — **pass**

| Item | Result |
| --- | --- |
| All technical | pass |
| age_appearance, body_proportions, skin_tone, eye_colour, hair_style | pass |
| **mark_side** | **pass** — “A small subtle scar mark is visible on the eyebrow on screen-left (his own right side).” |

Asset: `ast_b7ade2f3-1067-4cbe-90f0-2dec34b4c48a`.

### Fuller natural brows — **fail**

| Item | Result |
| --- | --- |
| All technical | pass |
| age_appearance, body_proportions, skin_tone, eye_colour, hair_style | pass |
| **mark_side** | **fail** — “No scar visible on own right eyebrow (screen-left).” |

Asset: `ast_730a131a-3ee4-4150-82ee-7b3438d830d2`.

### Centred part — **fail**

| Item | Result |
| --- | --- |
| All technical | pass |
| age_appearance, body_proportions, skin_tone, eye_colour, hair_style | pass |
| **mark_side** | **fail** — “No scar visible on screen-left (own right) eyebrow.” |

Asset: `ast_62862ece-b515-4200-a8ff-0c890a7c9184`.

**Workflow state** on all three: `clear` (the reviewer answered; this is not `needs_person`).

## Why they still look good to a human

Human “this looks fine” usually means face, lighting, hair, and expression. The pipeline treats **identity marks** as **hard must-pass** items when the card specifies them. Aarav’s card requires a **small subtle scar on the own-right eyebrow**. That is:

- Easy to miss at a glance.
- Hard for the image model to render consistently (especially when described as “subtle”).
- Exactly what `mark_side` is written to catch.

The two failed images passed **hair_style**, **skin_tone**, **age**, and the rest. So QC is **not** saying the portraits are generally poor; it is saying **the brief’s mark is missing or not visible enough for the reviewer to certify**.

## Root cause analysis

### 1. Generation compliance (primary)

Two of three Nano Banana calls did not produce a certifiable eyebrow scar on the correct side. One did. Same brief, same pipeline, different outputs. That is normal variance for a subtle facial mark at 1K.

Evidence: only `mark_side` differs between pass and fail; vision evidence explicitly says “no scar visible” on the fails.

### 2. Frozen prompts from the run (contributing)

Stored prompts under each asset’s `prompt.txt` are what was actually sent. They were **not** regenerated after later code fixes. They still contain:

- **Feminine pronouns** for a male character (`her own right eyebrow`, `her own right ear`) because the run used the pre-fix template.
- **Mira-style design lines** on options 2 and 3, for example Fuller natural brows still says the hair is “tucked behind her own right ear” while also saying “Keep this hairstyle unchanged: short textured black hair”. That contradiction can weaken adherence to the scar and other identity lines.

Example (first line of `ast_730a131a-…/prompt.txt`): scar is requested, but gender and hair instructions conflict.

The codebase now builds **his** / short-hair option text in `designOptionsFor` (`src/prompts/recipes.ts`). **These three files on disk are historical** and explain part of the miss rate. This report does **not** change or regenerate those images.

### 3. QC rules and reviewer (working as designed)

- Checklist expected text for `mark_side`: `a small subtle scar on own right eyebrow` (from `character.marks` on the fixture).
- Reviewer instruction requires evidence to name **screen-left/screen-right** and **own left/own right** (`src/qc/gemini-reviewer.ts`).
- The generation prompt is excluded from the QC packet so the model cannot pass by reading the prompt text.

The pass on Part off his own right shows the same reviewer and rules **can** pass when the scar is visible. This is not a systemic false-fail on all Aarav images.

### 4. Not the cause

| Hypothesis | Finding |
| --- | --- |
| “QC fails because approval is pending” | False. QC ran before any Studio approval. |
| “view_consistency failed” | False at design stage. `view_consistency` is not mustPass without four attached views. |
| “identity_matches_reference failed” | False at design stage. No reference image attached; item not mustPass. |
| “Technical / blank / watermark” | All passed. |
| “Reviewer saw the generation prompt” | `sawGenerationPrompt: false` on stored reports. |
| “Cheek-mole calibration forced eyebrow fail” | Aarav QC used Gemini vision with eyebrow-specific evidence, not the local cheek-pixel mole judge. |

### 5. Stale ranking file (display only)

`outputs/AARAV_DEMO/candidate-comparison.json` still shows `qcStatus: fail` on all three rows from an earlier ranking pass. **`assets/*/qc.json` after vision QC is authoritative** (one pass, two fail). Do not use the comparison file alone to explain QC.

## Gate impact (why QC fail matters)

`qcQualifies` and `sheetStartBlock` (`src/workflows/gates.ts`) require `qcStatus: pass` and a passing `mark_side` in the stored report. A Studio approval on a QC-fail design **does not** start reference views. That is intentional: the sheet must not propagate an identity missing the card mark.

## Recommendations (through design stage only)

**For today’s demo without new paid calls**

- Treat **Part off his own right** as the QC-qualified design for Studio approval and the live next-stage trigger.

**For a future regeneration (not done in this report)**

- Use current `designOptionsFor` / `ownWords` prompts so Aarav gets **his** and short-hair variations only.
- If the brief stays “subtle scar”, expect occasional `mark_side` fails; repairs are a separate authorization.
- Optionally make the mark slightly more visible in the **brief** only if production approves a card change (do not silently edit the stored demonstration brief).

**For QC tooling clarity**

- Keep showing per-item evidence on the review page (failed item name + evidence). Overall “QC fail” alone reads like “bad image” when only `mark_side` failed.

## Files used for this debug

| Path | Role |
| --- | --- |
| `fixtures/aarav-demo/project.json` | Mark: own-right eyebrow scar |
| `outputs/AARAV_DEMO/assets/*/qc.json` | Final per-item answers |
| `outputs/AARAV_DEMO/assets/*/prompt.txt` | Prompt actually used at generation |
| `outputs/AARAV_DEMO/qc-spend.json` | Vision review costs |
| `src/qc/checklist-v2.ts` | Checklist construction |
| `src/qc/gemini-reviewer.ts` | Reviewer rules |
| `src/workflows/gates.ts` | Why QC fail blocks the sheet |

## Summary table

| Design | Human impression | QC verdict | Blocked item | Likely cause |
| --- | --- | --- | --- | --- |
| Part off his own right | Good portrait | pass | — | Scar visible on correct side |
| Fuller natural brows | Good portrait | fail | mark_side only | Scar not visible; prompt also contradicts short hair |
| Centred part | Good portrait | fail | mark_side only | Scar not visible; Mira-style variation in stored prompt |

**Conclusion:** QC is enforcing the **character card mark**, not rejecting “good-looking” images wholesale. Two images failed because the **eyebrow scar was not visible to the independent reviewer**, consistent with **incomplete generation compliance** and **outdated prompt text** on the stored run. One image passed under the same rules.