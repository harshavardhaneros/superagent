# Eros image pipeline

Local image-generation pipeline for the Eros Super Agent. It builds stills from structured fixtures, stores every file with metadata, and reviews them separately from the generator.

Nano Banana is the only image model. The default id is `gemini-nano-banana-3`. See `docs/providers/nano-banana.md`.

## Setup

```bash
npm install
cp .env.example .env
npm test
```

Mock runs do not need an API key and do not spend money.

## Commands

```bash
npm run eros -- doctor
npm run eros -- character --character MIRA
npm run eros -- approve --asset ast_...
npm run eros -- reference-sheet --asset ast_...
npm run eros -- status
npm run eros -- costs --project FIRST_LIGHT_DEMO
npm run eros -- budget --project FIRST_LIGHT_DEMO
```

Put the Nano Banana key in `.env` as `NANO_BANANA_API_KEY`. That file is gitignored. Cost rules are in `docs/cost-tracking.md`. The local ledger is not the production Postgres ledger.

Outputs land in `outputs/FIRST_LIGHT_DEMO/`, including `gallery.html`.

A paid call also needs `NANO_BANANA_API_KEY`, `NANO_BANANA_ALLOW_PAID=true`, and:

```bash
npm run eros -- character --character MIRA --live --confirm-paid
```

The local ledger stops at `NANO_BANANA_MAX_CALLS`.

## Layout (Option C)

- `apps/production/src/` — **Production API**: CLI (`npm run eros`), workflows, Nano Banana, QC, MCP, Studio, storage
- `src/` — compatibility symlink → `apps/production/src` (legacy imports)
- `packages/contracts/` — shared Zod (`@eros/contracts`)
- `plugin/eros/` — **unified Claude plugin** (agents, skills, commands, `.mcp.json`); see [plugin/eros/README.md](plugin/eros/README.md)
- `fixtures/` — World Bible project JSON (e.g. `first-light-demo`, `the-last-letter`)
- `docs/architecture/` — plugin ↔ Production API map; `docs/reports/` — audits and QC reports
- `scripts/README.md` — batch, gallery, QC, dev, and validate scripts
- Migration reports: `EROS_D1_*` … `EROS_D5_*`, `EROS_REPOSITORY_FINAL_ORGANISATION.md`, `EROS_TLL_25_IMAGE_OPUS_REQC_READINESS.md`

Prepare TLL v2_simple re-QC dry-run manifest (no Opus calls): `npm run reqc:dry`

Expression, costume, prop, location, storyboard, and keyframe recipes are written. Their generation workflows are the next milestones and are not pretending to run.

## What is not in this repository

- `outputs/` (generated images, QC records, cost ledgers), `models/` and `runtime/` (local Qwen weights and llama.cpp), `logs/`, and `.env` are kept out of git.
- About 29 regression tests read earlier runs under `outputs/` or the local Qwen runtime, so they fail on a fresh clone. Everything else runs with `npm ci` and `node --experimental-strip-types --test tests/unit/*.test.ts tests/integration/*.test.ts`.
- `scripts/production/prj-1147-validate-handoff-and-manifest.ts` needs the PRJ_1147 world-brief HTML, which is not public.
- Copy `.env.example` to `.env` and add your own keys. Never commit keys.
