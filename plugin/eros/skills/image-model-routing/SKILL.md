---
name: image-model-routing
description: Which model makes which picture in EROS, and the evidence. Today every picture is Nano Banana and every verdict is Claude Opus (decision 0002). Use before adding a provider, changing a model id, or when a picture class keeps failing and someone proposes a different model.
---

# image-model-routing

Harsha doc D.2: "Which model for which picture, with the evidence from your tests."

## Trigger

- Someone proposes a new image model or a model swap.
- A deliverable class fails at the cap after its recipe was fixed.
- A provider's price or limit changes.

## The table today

| Picture | Model | Why |
|---|---|---|
| All look-dev images, storyboard frames, keyframes, frame patches | Nano Banana `gemini-nano-banana-3` | Decision `docs/decisions/0002-nano-banana-for-every-image.md`. Identity holds with up to 4 character references; 116/116 look-dev images passed. |
| QC verdicts | Claude Opus `claude-opus-5-5` (`qc-reviewer`) | Independent of the generator; it never sees the prompt. |

## Steps (before changing the table)

1. Check whether a recipe fix solves the failure first (`prompt-image`). Example: framing failures on close-ups were a recipe problem, not a model problem.
2. Read the vendor's current API docs. Write the limits and prices with the date in `docs/providers/<vendor>.md` (team rule 3).
3. Run a small paid comparison, only with the owner's OK: the same cards, the same QC, at least 5 pictures per class.
4. Record the result and the decision in `docs/decisions/`. Then change `src/providers/`.

## Rules

- Keys live only on the server. A provider is reached only through the ledger (`provider_calls`).
- Never switch models inside a repair ladder. Attempts stay comparable.

## Example

In 2026-12 storyboard close-ups kept coming back as medium shots. A model swap was proposed. Step 1 found the cause in the recipe instead: wide references, and framing named late in the prompt. The close-shot recipe was tried on the same model first. The table stayed as it is.

## Failure

- A provider is unavailable or refuses: report the code and stop. Do not fall back silently to another model.
