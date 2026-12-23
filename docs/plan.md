# Plan

Nano Banana stills for the Eros image pipeline. Local TypeScript runner. One `eros` plugin. Cost tracking is frozen.

## Done

- Milestone 0: schemas, prompt recipes, filesystem store, mock Nano Banana provider, agent notes in `plugin/eros/`.
- Milestone 1: character design workflow (fixture → prompt → provider → QC → saved asset). Live pixels are not turned on.
- Milestone 2: reference-sheet workflow. It runs only from an approved identity image.
- Cost ledger: reserve before the provider call, usage-calculated cost kept separate from an invoice, recovery before a paid CLI generation. JSON ledger on this machine only. See `docs/cost-tracking.md`.

## Do not change

- Do not edit the cost tracker unless a paid call exposes a defect.
- Do not enable paid mode or call Nano Banana until the API key and a spend cap are approved.
- Do not add another image provider.
- Do not implement PostgreSQL, a shared multi-machine budget, or Asset Manager in this workspace yet.

## Next: image workflows on the same runner

Each deliverable stays its own workflow. Mock tests first. A paid image waits on the key and the cap.

1. Expressions. Approved face is Image 1. Recipe already exists. Wire the workflow.
2. Costume and prop. Use `MIRA_DAY_01` and `PROP_OLD_PHONE`.
3. Location design, then a separate scene key that keeps the layout and changes light only.
4. Storyboard. One frame per shot with `needsImage: true`.
5. Keyframes (first, middle, last) and frame patch. No video model.

## Later

Replace the local store with Asset Manager when the Production API exists. Keep a single `eros` plugin. The PostgreSQL ledger in `docs/migrations/001_provider_calls.sql` is the future cost store, not this milestone.

## Where the detail lives

- `docs/implementation-roadmap.md` — milestone list
- `docs/architecture.md` — runner shape
- `docs/agent-design.md` — agents and QC
- `docs/prompt-engineering.md` — recipes
- `docs/cost-tracking.md` — frozen ledger rules
- `docs/providers/nano-banana.md` — model and API
