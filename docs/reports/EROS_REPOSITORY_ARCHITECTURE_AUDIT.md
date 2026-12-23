# EROS Repository Architecture Audit

**Repository:** `/devwork/harsha/super_agent`  
**Date:** 2026-12-18  
**Scope:** ~367 non-generated files to depth 3 (excludes `node_modules`, `outputs/**`, `runtime/llama-cpp-cpu/build/**`, large llama `src` trees)

## 1. Executive summary

EROS is correctly modeled as **one unified plugin** (`plugin/eros`) plus a **monorepo-style TypeScript runtime** at `src/`. Claude Code discovers agents, skills, and commands only under `plugin/eros/`. All executable logic (generation, QC, MCP, Studio, storage) lives in `src/` and is reached via `npm run eros`, scripts, and `process.cwd()`-relative paths.

**Main problems:** (1) plugin is **not portable** without the full repo checkout; (2) **no** `plugin/eros/.mcp.json` — MCP is application-started; (3) **scripts/** is a flat dump of 33 utilities; (4) **108** markdown files under `docs/` with heavy `docs/reports/` churn; (5) duplicate **QC agent** personas (`qc-reviewer` vs `image-qc-reviewer`); (6) reference archives at repo root and `.reference/v2multi/` parallel to plugin.

**Not recommended now:** moving `src/` into `plugin/eros/src/` without a coordinated package split — would touch 122 TypeScript modules, all tests, and every script import.

## 2. Existing structure (top level)

```text
super_agent/
├── plugin/eros/          # Unified Claude plugin (32 files)
├── src/                  # Runtime (122 .ts modules)
├── scripts/              # 33 dev/batch/host scripts
├── tests/                # 58 unit + integration tests
├── fixtures/             # Project World Bibles (6 demos + TLL)
├── docs/                 # 108 .md (reports, modules, qc, providers, architecture)
├── data/pricing/         # Pricing catalog inputs
├── models/qwen3-vl-8b/   # Local model weights (optional)
├── runtime/llama-cpp-cpu/ # CPU llama build + calibration (large)
├── dist/                 # Static exports (galleries)
├── logs/                 # Local logs (tunnel, tmux host)
├── outputs/              # Generated assets (gitignored data)
├── .reference/v2multi/   # Read-only v2multi reference tree
└── Root PDFs/ZIPs        # Preserved reference archives
```

## 3. Inventory (representative)

| Directory/file | Current purpose | Contains | Used by | Proposed location | Action |
| --- | --- | --- | --- | --- | --- |
| `plugin/eros/.claude-plugin/plugin.json` | Plugin manifest | name, version | `claude plugin validate` | Stay | Keep |
| `plugin/eros/agents/*.md` | Subagent defs | 11 agents | Claude Code | Stay | Keep |
| `plugin/eros/skills/**/SKILL.md` | Skills | 11 skills | Claude Code | Stay | Keep; align with `src/qc` versions |
| `plugin/eros/commands/*.md` | Commands | 8 commands | Claude Code | Stay | Keep |
| `plugin/eros/README.md` | Plugin docs | install map | Developers | Stay | **Added** |
| `src/cli/main.ts` | CLI entry | doctor, generate, review | `npm run eros` | Stay at root `src/` | Keep (runtime lib) |
| `src/workflows/run.ts` | Generation orchestration | all stages | CLI, tests | Stay | Keep |
| `src/providers/nano-banana.ts` | Image provider | NB3 only | workflows | Stay | Keep |
| `src/qc/*` | QC system | checklists, enforce, Opus | MCP, Studio, tests | Stay | Keep |
| `src/mcp/eros-qc-mcp.ts` | Unified QC MCP | 5 tools | Opus QC sessions | Stay | Keep; do not duplicate server |
| `src/review/server.ts` | Studio HTTP | :4173 default | review command | Stay | Keep |
| `src/storage/fs-store.ts` | Asset IO | `outputs/` | All pipelines | Stay | Keep |
| `scripts/*.ts` | Batch/dev tools | QC, gallery, demos | Operators | Stay; **indexed** in `scripts/README.md` | Document |
| `tests/unit|integration` | Regression | mocks only | CI local | Stay | Keep |
| `fixtures/*` | World Bibles | JSON projects | tests, CLI | Stay | Keep |
| `docs/reports/*` | Audit/history | 80+ reports | Humans | Stay; use `docs/architecture/` for stable maps | Organize by index |
| `docs/architecture/*` | Stable architecture | plugin map | Developers | Stay | **Added** |
| `runtime/llama-cpp-cpu` | CPU VLM bench | build artifacts | optional QC experiments | Stay | Keep out of plugin package |
| `models/` | Checkpoints | qwen3-vl | runtime scripts | Stay | Keep out of plugin |
| `outputs/` | User data | assets, qc | runtime | Stay | Never in plugin |
| `dist/` | Build output | galleries | cloudflare export | Stay | Keep |
| `.reference/v2multi/` | Reference impl | production plugin copy | audit docs only | Stay | Do not merge into eros |
| Root `*.pdf`, `*.zip` | Reference archives | Harsha/v2multi | cited in reports | Root or future `docs/reference/` | **No move** (paths cited) |
| `node_modules/` | deps | MCP SDK, zod | npm | Stay | Do not touch |

### Classification counts

| Class | Location | File count (approx.) |
| --- | --- | ---: |
| Plugin metadata + instructions | `plugin/eros/` | 32 |
| Runtime implementation | `src/` | 122 |
| Tests | `tests/` | 58 |
| Dev scripts | `scripts/` | 33 |
| Documentation | `docs/` | 108 |
| Fixtures | `fixtures/` | 6 projects |
| Generated/user data | `outputs/` | thousands (excluded) |

## 4. Unified plugin architecture (actual)

See [../architecture/EROS_UNIFIED_PLUGIN_MAP.md](../architecture/EROS_UNIFIED_PLUGIN_MAP.md).

```text
Claude Code
    |
    v
plugin/eros  (agents, skills, commands, plugin.json)
    |
    |  references in SKILL.md ───────────────┐
    v                                          v
npm run eros ──> src/cli ──> src/workflows ──> providers
                    |              |
                    +--> src/qc <-- MCP (eros-qc-mcp.ts)
                    |
                    +--> src/review (Studio, dashboards)
                    |
                    +--> src/storage --> outputs/{projectId}/
```

## 5. Misplaced / scattered findings

### A. Agents

- All production agents are under `plugin/eros/agents/`.
- **Duplicate role:** `image-qc-reviewer.md` documents disabled local vision; `qc-reviewer.md` is production Opus MCP. Keep both for historical `qc.json` reviewer id compatibility.
- No stray agent defs outside `plugin/eros` except `.reference/v2multi/...` (reference only).

### B. Skills

- All 11 skills under `plugin/eros/skills/`.
- `qc-judgement` documents `character_design_v2_simple` and `reference_view_v2_simple` (aligned with code).
- Skills correctly point at `src/qc/` paths — not duplication, cross-layer docs.

### C. Commands

- All 8 under `plugin/eros/commands/`. No duplicate slash definitions in `src/`.

### D. MCP

- **Single** implementation: `src/mcp/eros-qc-mcp.ts` + `ephemeral-qc-mcp-http.ts`.
- Plugin manifest does **not** declare MCP; Opus harness injects `mcp.json` at runtime.

### E. Image generation

- Organized by **layer**: `workflows/` (stage), `prompts/` + `look/` (brief), `providers/` (nano), `image/` (png, crops). Reasonable; not reorganized in this pass.

### F. QC

- Centralized in `src/qc/` with `task-qc-registry.ts`, separate technical (`technical-v2.ts`) and semantic checklists. Opus in `src/qc/claude-code/`. Budget reservation present. Append-only submissions in `outputs/.../qc-verdict-submissions/`.

### G. Scripts vs runtime

- `scripts/` = operator/dev tools only; **not** imported by plugin loader.
- `runtime/` = llama-cpp CPU stack; optional; separate from Claude plugin.

## 6. Proposed target structure (phased)

**Phase A (done):** Documentation indexes — `plugin/eros/README.md`, `docs/architecture/`, `scripts/README.md`.

**Phase B (future):** Optional physical `scripts/{gallery,qc,development}/` moves with path updates in docs only when every caller is migrated.

**Phase C (future):** `plugin/eros` npm workspace package re-exporting `src` OR moving implementation under `plugin/eros/src` with root re-exports — requires dedicated migration sprint and CI.

Example long-term (not applied):

```text
plugin/eros/
  .claude-plugin/
  agents/ skills/ commands/
  README.md
src/                    # remains canonical until Phase C
```

## 7. Migration plan (this engagement)

| Step | Risk | Status |
| --- | --- | --- |
| Audit + reports | None | Done |
| Plugin README + architecture map | Low | Done |
| Scripts index | Low | Done |
| Move `src` into plugin | High | **Deferred** |
| Reorganize `outputs/` or `fixtures/` | High | **Not done** |
| Add `plugin/eros/.mcp.json` | Medium | **Deferred** (must not break ephemeral Opus flow) |

## 8. Risks and rollback

- **Risk:** Physical moves break `process.cwd()` assumptions (`PLUGIN_DIR`, `outputRoot`, fixture paths).
- **Rollback:** Git revert; no historical data touched in this pass.
- **Validation:** `claude plugin validate ./plugin/eros` ✔; unit tests 259/261 pass (2 pre-existing failures).

## 9. Duplicates / obsolete candidates

| Item | Notes | Action |
| --- | --- | --- |
| `image-qc-reviewer` agent | Legacy id | Keep; document |
| `.reference/v2multi/.../plugins/eros` | Reference | Keep separate |
| Multiple cloudflare export scripts | Different dashboards | Keep; indexed |
| `docs/reports/EROS_QC_PLUGIN_IMPLEMENTATION` suggesting `eros-qc` sibling plugin | Superseded by unified eros | Document only; do not split plugin |