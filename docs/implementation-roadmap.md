# Implementation roadmap

## Milestone 0 — done in this workspace

Architecture notes, Zod schemas, agent contracts in `plugin/eros/`, Nano Banana research note, prompt recipe library, filesystem store, mock provider.

## Milestone 1 — implemented, live call waiting

Character Design workflow: fixture → face prompt → provider → QC → saved asset and gallery.

The live call is blocked until an API key is present and the spend flag is set. Mock tests cover the path.

## Milestone 2 — reference sheet workflow implemented

The sheet workflow runs only from an approved identity asset and records that asset id on the provider request. A real sheet still needs the paid call.

## Milestone 3 — expressions

Expression recipe and skill exist. The workflow is not wired. It must take the approved face as Image 1.

## Milestone 4 — costume and prop

Recipes exist for costume, costume edit, prop, and prop sheet. Workflows are next, using `MIRA_DAY_01` and `PROP_OLD_PHONE`.

## Milestone 5 — location and scene key

Location design and scene-key recipes are separate. Scene keys must reference the location design and store colour statistics. Colour means are already computed for PNG. They are not yet written onto a scene-key record.

## Milestone 6 — storyboard

One frame per shot with `needsImage: true`, using Rishi’s shot fields and approved references.

## Milestone 7 — keyframes and frame patch

First, middle, last, and `FRAME_PATCH` recipes exist. They must not call a video model.

## Milestone 8 — shared plugin merge

Replace the local store with Asset Manager uploads. Add MCP tools only when the Production API exists. Keep a single `eros` plugin.

## Day-1 / day-2 target

Day 1 code is the character and reference-sheet path. Real pixels wait on the API key and an approved call cap.

Day 2 should wire expression, costume, and prop workflows on the same runner, then make one paid image per deliverable after the cap is confirmed.
