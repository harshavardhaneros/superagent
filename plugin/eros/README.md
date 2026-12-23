# EROS — unified image plugin

EROS is the **single Claude Code plugin** for the Eros Super Agent **image module**: character design, reference views, expressions, costumes, props, locations, scene keys, storyboards, keyframes, and **independent QC**. This directory is what Claude discovers when you use `--plugin-dir ./plugin/eros` or install the `eros` plugin from a marketplace.

The plugin is **not** a self-contained npm package. Generation, storage, technical QC, Opus MCP review, Studio UI, and cost ledgers live in the **Production API** at `apps/production/src/` (root `src/` symlink). Run commands from the repo checkout with `npm run eros`.

## Layout in this directory

| Path | Role |
| --- | --- |
| `.claude-plugin/plugin.json` | Plugin identity (`eros`, v0.3.0-image) |
| `agents/` | Subagent definitions (design, QC, production roles) |
| `skills/` | Task instructions (QC judgement, recipes, stages) |
| `commands/` | User-invoked slash-style command docs |
| `hooks/` | `no-secrets` PreToolUse hook: refuses reading or printing key files and key variables (team rule 5) |

## Agents (11)

| Agent | Purpose |
| --- | --- |
| `character-designer` | Identity portrait candidates |
| `reference-sheet-maker` | Four reference views |
| `expression-maker` | Expression sets |
| `costume-designer`, `prop-designer`, `location-scene-designer` | Element stills |
| `shot-planner` | Stand-in shot list + shot-list QC (Rishi's step 6) |
| `storyboard-maker`, `keyframe-maker` | Sequence frames |
| `image-production-coordinator` | Cross-stage coordination |
| `qc-reviewer` | **Opus MCP** semantic QC (production). Stored reports from before 2026-12 may name `image-qc-reviewer`; the schema still accepts that label. |

## Skills (13)

- Stage skills: `character-design`, `reference-sheets`, `expressions`, `costumes`, `props`, `locations-and-scene-keys`, `shot-list` (stand-in for Rishi's step 6), `storyboard-frames`, `keyframes`.
- System skills: `prompt-image` (the prompt formula; recipes in `apps/production/src/prompts/recipes.ts`), `image-model-routing` (Nano Banana for every picture, decision 0002), `image-qa` (numbers, checklist, verdict, repair ladder), `qc-judgement` (the reviewer's per-task rules in `references/tasks/`).

Every SKILL.md has a trigger, steps, rules, an example and failure handling (Harsha doc H).

## Commands (11)

- `/eros:looks <PROJECT>`: look development up to G1.
- `/eros:make-film <PROJECT>` and `/eros:status <PROJECT>`: shared with Rishi's and Charith's modules.
- Single steps: `generate-character`, `generate-expressions`, `generate-costume`, `generate-prop`, `generate-location`, `generate-storyboard`, `generate-keyframes`, `image-status`. Each points at the matching workflow; execution is via `npm run eros` and `apps/production/src/workflows/run.ts`.

## MCP (QC)

Unified server implementation: **`apps/production/src/mcp/eros-qc-mcp.ts`**.

`plugin/eros/.mcp.json` points Claude at the **Production API** MCP endpoint (`EROS_MCP_URL`, `EROS_TOKEN` — never committed). Claude Opus **batch QC** additionally starts an **ephemeral HTTP** MCP server (`apps/production/src/mcp/ephemeral-qc-mcp-http.ts`) and passes `--mcp-config` from a scratch session (`apps/production/src/qc/claude-code/session-profile.ts`). Tool names: `mcp__eros_qc__get_qc_packet`, `get_qc_picture`, `add_qc_answers`, `record_qc_verdict`, `record_qc_miss`.

## Two ways in, per character

- **Your photos:** add `uploads` and `uploadConsent` to the character card. The design is made from the photos (`src/workflows/uploads.ts`, recipe `character_from_upload`), and QC adds the must-pass `identity_matches_upload`. Everything downstream follows from that design.
- **AI designs it:** a hero card (`hero: true`, or on screen in 3+ scenes and not a variant) gets 3 options. Claude Opus picks one with reasons that cite the card (`src/look/design-selection.ts`, written to `design-selection/<CODE>.json` and `design-freeze.json`). Other characters get 1 option. A person confirms at G1.

## Runner (paid; Opus QC + 3-attempt repair on every image)

```
EROS_OUTPUT_ROOT=<root> node --experimental-strip-types scripts/production/prj-1147-fresh-grid-run.ts --confirm-paid \
  --fixture fixtures/<PROJECT>/project.json --stage designs|refs|expressions|costumes|props|locations|scenes|storyboard|keyframes [--only CODES]
```

## Image generation pipeline

1. **Fixture** (`fixtures/<project>/project.json`) — World Bible.
2. **Prompt** — `src/prompts/recipes.ts` + `src/look/brief.ts`.
3. **Provider** — `src/providers/nano-banana.ts` (Nano Banana 3 only).
4. **Store** — `src/storage/fs-store.ts` → `outputs/<projectId>/assets/`.
5. **Technical QC** — `src/qc/technical-v2.ts`, `src/qc/enforce.ts`.
6. **Semantic QC** — task checklists in `src/qc/task-qc-registry.ts`; Opus via MCP.
7. **Studio** — `src/review/server.ts` (default port 4173).
8. **G1** — `src/workflows/gates.ts`, `lookdev-package.ts`.

## QC checklist versions (current code)

| Stage | Version |
| --- | --- |
| Expression | `v2_simple` |
| Character design | `character_design_v2_simple` |
| Reference view | `reference_view_v2_simple` |
| Costume / prop / location / scene key | `costume_v1` / `prop_v1` / `location_v1` / `scene_key_v1` |
| Storyboard frame | `storyboard_v1` |
| Keyframe, frame patch | `keyframe_v1` |

Historical `qc.json` / submissions keep their recorded `checklistVersion`.

## Install / load

```bash
cd /path/to/super_agent
npm install
claude plugin validate ./plugin/eros   # optional
claude --plugin-dir ./plugin/eros
```

For local Studio: `npm run eros -- review --fixture fixtures/the-last-letter/project.json --port 4173`

## External dependencies

- Node ≥ 22.6
- `.env` — `NANO_BANANA_API_KEY`, paid flags (see `.env.example`)
- Claude Code + Opus for MCP QC (authorized batches only)
- Optional: `runtime/llama-cpp-cpu` for local CPU vision experiments (not production Opus QC)

## More documentation

- [docs/architecture/EROS_UNIFIED_PLUGIN_MAP.md](../../docs/architecture/EROS_UNIFIED_PLUGIN_MAP.md)
- [docs/reports/EROS_REPOSITORY_ARCHITECTURE_AUDIT.md](../../docs/reports/EROS_REPOSITORY_ARCHITECTURE_AUDIT.md)