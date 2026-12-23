# Image generation

Module 2 in Harsha's assignment, version 1.0, 10 December 2026. This repository is the local runner described in `docs/architecture.md`. It is not the cloud Production API, and it does not add a second MCP server.

## Scope that this runner completes

Character design options, human selection, reference-sheet views, Kling Element source records, technical QA, independent checklist QC, the capped repair ladder, and expression sets made from the approved sheet.

Costume, prop, location, scene-key, storyboard, and keyframe generation exist in the runner from earlier work. The character workflow does not start them. A later stage runs only when `continuePastExpressions` is set. That flag is not the character-module path.

## Who decides

The review page records a person's design selection. The runner does not select or approve an asset because QC passed. G1 Look & Voice lock is not written here. Voice casting belongs to the next module.

## Tools

`src/tools/lookdev.ts` exposes the local equivalents of `request_design_options`, `choose_image`, `request_sheet`, `request_expressions`, `request_element`, and `choose_look`. `request_element` lists the approved design and the four sheet views. It does not generate a costume or a video.

## QC

Technical checks measure size, aspect ratio, blankness, and unwanted text. Colour comparison waits for a scene key. The reviewer packet can contain the checklist, the picture, references, measurements, and `SCREEN-LEFT` / `SCREEN-RIGHT` crops. It refuses the generation prompt. New verdicts use reviewer `qc-reviewer` and an overall verdict of `pass`, `fix`, or `fail`. `needs_person` is a workflow state, not an overall verdict. Older Mira files that still say `image-qc-reviewer` or a stored `needs_person` status stay readable and are not rewritten. A required `not_visible` or `fail` does not become a pass.

## Repair

The ladder is one same request, then a new prompt or references, then a targeted edit, then another model, then `needs_person`. The cap is four generation attempts. `needs_person` is the stop state after that, not a fifth call. Nano Banana 3 has no targeted-edit call in this adapter, so that step is recorded as unavailable. No alternative model is available, because Nano Banana 3 is the only selected image provider. A lost provider response is not sent again.

## Provider

Nano Banana 3 (`gemini-nano-banana-3`) is the selected image-generation provider for this project. The runner does not add a second generator or a model router. Mock mode remains for tests. No new paid call is part of this document.

## Conflict with the assignment

The assignment's state lives in Postgres `eros_v2` and a remote MCP server. This runner keeps the filesystem store and the existing ledger. The shared QC verdict is `pass | fix | fail`. When a required check cannot be answered, or the repair ladder has no supported next step, the asset workflow state is `needs_person` and the QC verdict stays `fail`. That is not a pass, and it is not a fifth generation attempt.
