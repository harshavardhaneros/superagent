# EROS — Harsha assignment architecture alignment

**Repository:** `/devwork/harsha/super_agent`  
**Date:** 2026-12-18  
**Authority:** Harsha Module 2 assignment (`Harsha_Image_Generation.pdf`, v1.0, 10 Dec 2026)  
**Supporting repo docs:** `docs/architecture.md`, `docs/modules/image-generation.md`, `docs/pipeline-plan.md`  
**Missing from workspace (not used as primary sources):** `eros_module2_image_generation_playbook.md`, `harsha_module2_two_page_brief.md` (confirmed absent; see `docs/modules/look-development.md`, `docs/reports/FINAL_INDEPENDENT_QC_COMPLETION.md`)

**Task type:** Research and documentation only — no `src/` moves, no new packages, no MCP workflow removal.

---

## 1. Exact relevant assignment requirements

### A. Product architecture (PDF §A, §B)

| Requirement | Assignment text (abridged) |
| --- | --- |
| **One unified plugin `eros`** | Claude plugin holds **all** modules’ skills, commands, agents, hooks — paths under `plugin/eros/`. |
| **Plugin bundle list** | `skills/<name>/SKILL.md`, `commands/*.md`, `agents/*.md`, `hooks/`, **`.mcp.json`**. |
| **No fragmentation** | One plugin; no second plugin; no private copies; skill names by **functional area**, not owner. |
| **Production API (cloud)** | Sole holder of **vendor keys**, pay-once **ledger**, **budget**, **job queue**, **working files**, **ffmpeg**, provider execution; exposes **remote MCP server** for Claude. |
| **Asset Manager** | Company file store (GCS + upload API); permanent record; signed links — **separate** from plugin and API process. |
| **Studio** | Human approval UI in cloud — not Claude. |
| **Secrets** | Keys only in Production API environment — **never** in plugin, skills, or git. |

### B. Team rules (PDF §B)

- Claude decides (skills); **server enforces** (budget, caps, gates, schemas).
- Every schema change goes through **`packages/contracts`** with contract tests first.

### C. Shared foundations (PDF §C)

| Foundation | Assignment |
| --- | --- |
| **State** | Postgres **`eros_v2`** on Production API — not chat/laptop. |
| **Access** | Skills read/write via **MCP tools**. |
| **Contracts** | Zod in **`packages/contracts`** (asset reference, ledger entry, QC verdict shapes). |
| **QC loop** | Code measurements → **qc-reviewer** (packet only, no prompt) → repair ladder with server caps. |

### D. Harsha’s module (PDF §D)

| Area | Requirement |
| --- | --- |
| **Deliverables** | Sheets, expressions, costumes, props, locations, scene keys, storyboards, keyframes, model routing, QA + regeneration. |
| **Skills** | Owned under `plugin/eros/skills/` (e.g. `prompt-image`, `reference-sheets`, `qc-judgement`, `image-qa`, …). |
| **MCP tools** | Assignment cites server files such as `lookdev.ts`, `production.ts` with `get_qc_packet`, `submit_qc_verdict`, `request_*` — on **Production API**, not inside the plugin. |
| **Providers** | `packages/providers` adapters (Nano Banana exists in reference repo; GPT Image TBD). |

### E. MCP (inferred from assignment + v2multi reference in `.reference/v2multi/`)

- Plugin **`.mcp.json`** points Claude at the **remote Production API MCP** endpoint using **environment placeholders** (URL + bearer token), not embedded secrets.
- Automated QC / E2E child sessions in v2multi **stage a sanitized plugin copy without `.mcp.json`** and supply a **session `mcp.json`** — same server, session-specific URL/token.

---

## 2. Current implementation mapping

### 2.1 `plugin/eros/` (Claude surface)

| Assignment path | Present? | Notes |
| --- | ---: | --- |
| `.claude-plugin/plugin.json` | Yes | `eros`, v0.3.0-image |
| `agents/*.md` | Yes | 11 agents including `qc-reviewer`, `image-qc-reviewer` |
| `skills/**/SKILL.md` | Yes | 11 skills; `qc-judgement` references `src/qc/*` |
| `commands/*.md` | Yes | 8 commands (`generate-*`, `image-status`) |
| `hooks/` | **No** | Gap vs assignment bundle list |
| `.mcp.json` | **No** | Gap vs assignment; v2multi reference plugin has it |

Skills and commands **describe** workflows; they do **not** embed TypeScript. Execution is documented as `npm run eros` → root `src/` (`plugin/eros/README.md`).

### 2.2 Root `src/` (executable “server” code today)

This tree is **not** inside `plugin/eros/`. It behaves as a **local monolithic stand-in** for pieces the assignment places on Production API:

| Assignment component | Current location | Fidelity |
| --- | --- | --- |
| Vendor execution | `src/providers/nano-banana.ts` | Nano Banana only; keys via `.env` / env on **this machine** (not production isolation model) |
| Ledger / budget | `src/cost/*`, `outputs/*/provider_calls.json` | Local JSON, not `eros_v2.provider_calls` |
| Job queue | Not implemented | — |
| Working files | `src/storage/fs-store.ts` → `EROS_OUTPUT_ROOT` / `outputs/` | Local FS, not `local_files` + GCS |
| MCP server | `src/mcp/eros-qc-mcp.ts` (+ `ephemeral-qc-mcp-http.ts`) | **QC-focused tool subset**; server key `eros_qc` |
| lookdev / production tools | `src/tools/lookdev.ts` | Direct function calls to `workflows/run.ts`, not HTTP MCP |
| FFmpeg / video | Absent | Per assignment out-of-scope |
| Studio UI | `src/review/server.ts` (:4173) | Local review server, not cloud Studio |
| Zod contracts | `src/schemas.ts` | **Not** `packages/contracts` |

`docs/architecture.md` and `docs/modules/image-generation.md` **explicitly state** this repo does not call the cloud Production API, Asset Manager, or database — it is a **module runner prototype**.

### 2.3 MCP and Opus reviewer flow (inspected)

| Piece | Implementation |
| --- | --- |
| Unified server code | `src/mcp/eros-qc-mcp.ts` — tools: `get_qc_packet`, `get_qc_picture`, `add_qc_answers`, `record_qc_verdict`, `record_qc_miss` |
| Ephemeral HTTP | `startEphemeralQcMcpHttp` — random port, bearer token, single session |
| Scratch config | `prepareQcSessionDir` writes `mcp.json` via `mcpConfigJson()` with `${EROS_MCP_URL}`, `${EROS_TOKEN}` |
| Child Claude | `run-opus-image-qc.ts` spawns `claude` with `--strict-mcp-config`, **staged** minimal plugin (qc-reviewer only), not full `plugin/eros` |
| Plugin MCP file | None — human-driven `claude --plugin-dir ./plugin/eros` has **no** default MCP wiring |

Reference v2multi plugin (`.reference/v2multi/.../plugins/eros/.mcp.json`):

```json
{
  "mcpServers": {
    "eros": {
      "type": "http",
      "url": "${EROS_MCP_URL:-http://localhost:8820/mcp}",
      "headers": { "Authorization": "Bearer ${EROS_TOKEN}" }
    }
  }
}
```

### 2.4 `packages/`, database, Asset Manager

| Assignment artifact | In `super_agent`? |
| --- | ---: |
| `packages/contracts` | **No** — only `.reference/v2multi/.../packages/*` |
| `packages/providers` | **No** — provider in `src/providers/` |
| Postgres `eros_v2` | **No** — `docs/migrations/001_provider_calls.sql` is forward-looking |
| Asset Manager / GCS | **No** — filesystem store only |

### 2.5 `runtime/`, `scripts/`, `tests/`

| Path | Role |
| --- | --- |
| `runtime/llama-cpp-cpu/` | Optional local CPU vision experiments — **not** assignment Production API |
| `scripts/` | 33 operator scripts importing `../src/*` — batch QC, gallery export, TLL studio checks |
| `tests/` | Unit + integration against local runner |

### 2.6 Path resolution today

| Symbol | Resolution |
| --- | --- |
| Plugin dir | `erosPaths().pluginDir` / `pluginDir()` (`session-profile.ts`; D0) |
| `outputRoot` | `EROS_OUTPUT_ROOT` or `outputs` (`config.ts`) |
| Scripts | Assume repo root CWD + `../src` imports |
| Fixtures | `fixtures/` relative to repo root in tests |

---

## 3. Architecture mismatches (assignment vs this repo)

| # | Assignment | Current repo | Severity |
| --- | --- | --- | --- |
| M1 | Production API (cloud) holds secrets, ledger, queue, MCP | Secrets in local `.env`; MCP server code in `src/mcp/`; ledger on disk | **Expected gap** (prototype), but must not **label** `src/` as “plugin” |
| M2 | Plugin includes `.mcp.json` → remote MCP | No plugin `.mcp.json` | **Compliance gap** for installable plugin |
| M3 | State in Postgres via MCP | Filesystem + JSON | **Expected gap** until platform |
| M4 | `packages/contracts` | `src/schemas.ts` | **Structural gap** |
| M5 | Full MCP tool surface (`lookdev.ts`, `production.ts`, …) | QC tools on MCP; lookdev as **local TS functions** | **Partial** |
| M6 | `hooks/` in plugin | Missing | Minor gap |
| M7 | Skills like `image-model-routing` | Not present | Module backlog |
| M8 | Asset Manager uploads | Local `outputs/` only | **Expected gap** |
| M9 | One MCP server (production) | Same **implementation**, but Opus uses `eros_qc` key vs v2multi `eros` | **Naming / tooling gap** |
| M10 | “Everything ships in plugin” | Interpreted as **Claude-facing artifacts**, not 122 TS modules | **Clarification required** — assignment also defines separate Production API |

**Interpretation of “everything ships inside the single eros plugin”:** In context of §A table, the plugin carries **what Claude Code loads** (skills, commands, agents, hooks, MCP **client config**). The Production API is a **separate part** in the same table. Server TypeScript for vendors, ledger, and MCP **listeners** belongs on the API side (reference: openspur / v2multi `apps/production`), not inside `plugin/eros/` source trees.

---

## 4. Option B audit (`packages/eros-runtime/`)

### 4.1 Ten questions

| # | Question | Answer |
| --- | --- | --- |
| 1 | What is `packages/eros-runtime/`? | As proposed in Phase C, it is a **renamed monolith slice** of today’s `src/` — a **local dev/install package**, **not** the assignment’s cloud Production API. |
| 2 | Does moving `src/` preserve plugin vs API separation? | **Only nominally.** Physically separates plugin folder from a npm package, but **does not** introduce API service boundaries (HTTP, DB, job queue, secret store) unless further split into `apps/production-api`. |
| 3 | What belongs **inside** `plugin/eros/`? | `SKILL.md`, commands, agents, hooks, `.mcp.json`, `plugin.json`, static references — **no vendor keys**, no provider SDK calls. |
| 4 | What stays **outside** the plugin? | Production API process, Asset Manager, Postgres, provider adapters, MCP **server** process, working file store, ffmpeg, Studio backend. |
| 5 | Plugin ↔ API communication? | Claude uses MCP tools over HTTP (`get_qc_packet`, `request_design_options`, …) per assignment; plugin `.mcp.json` supplies URL + token placeholders. |
| 6 | `.mcp.json` configuration? | Static in plugin: remote Production API endpoint; **no secrets** — `${EROS_MCP_URL}`, `${EROS_TOKEN}` from env/userConfig. |
| 7 | Does ephemeral Opus flow satisfy assignment? | **Yes, with v2multi precedent:** automated QC uses **same unified server** but **per-session** URL/token via scratch `mcp.json`; not a second server. |
| 8 | Static plugin MCP + dynamic reviewer config? | **Yes, coexist:** plugin `.mcp.json` for normal Claude Code sessions; Opus harness **overrides** with `--strict-mcp-config` + ephemeral URL (staged plugin without `.mcp.json`). |
| 9 | `packages/contracts` vs runtime package? | **Separate responsibilities:** contracts = shared Zod + contract tests; runtime/API = enforcement, providers, MCP handlers. Must not merge into one `eros-runtime` blob. |
| 10 | Is `packages/eros-runtime/` necessary? | **Not required by assignment.** Useful for **npm packaging** of the local runner; **misleading name** if it stands in for “Production API” without a later `production-api` package. |

### 4.2 Verdict on Option B

| Dimension | Verdict |
| --- | --- |
| Assignment compliance | **Partial** — improves install story but **does not** implement Production API / Asset Manager / `packages/contracts` |
| One-plugin requirement | **Neutral** — does not harm plugin if plugin stays markdown + `.mcp.json` only |
| Production API separation | **Weak** unless `eros-runtime` is explicitly labeled **dev stub** and later split |
| MCP | **Compatible** if `.mcp.json` added to plugin and server code remains outside plugin |
| Portability | **Helps** module install |
| Long-term maintenance | **Risk** of entrenching a vague “runtime” instead of **production-api** + **contracts** |

**Summary:** Option B is **not approved as assignment architecture**; it is at best a **transitional packaging** step for the **local runner**, not a substitute for Option C’s explicit Production API package.

---

## 5. Options A, B, C compared

| Criterion | **A — Current monorepo** (`plugin/eros` + root `src/`) | **B — `packages/eros-runtime`** | **C — Explicit Production API package** |
| --- | --- | --- | --- |
| Assignment compliance | **Honest prototype**; gaps documented in `docs/architecture.md` | Partial; naming risk | **Target-aligned** |
| One plugin | Yes | Yes | Yes |
| API separation | Logical only (`src/` ≠ plugin) | Physical package, same monolith | **Service/package boundary** |
| MCP | QC server in `src/`; no plugin `.mcp.json` | Same + npm entry | MCP in `apps/production` / `packages/production-api`; plugin `.mcp.json` → it |
| `packages/contracts` | Missing | Still missing unless added | **First-class** |
| Secrets | Local `.env` (dev) | Same | API-only in prod |
| Testability | Strong today | Similar | Contract tests + API integration |
| Deployment | Dev checkout | npm pack workspace | API deploy + plugin marketplace |

---

## 6. Recommended architecture

### 6.1 Strategic stance

1. **Treat `super_agent` as Harsha’s module development monorepo** until it merges into the full openspur / production repository described in the PDF.
2. **Preserve one plugin** — `plugin/eros/` — for all Claude-facing material.
3. **Do not move server implementation into the plugin directory.**
4. **Evolve root `src/` toward `packages/production-api` (or `apps/production`) + `packages/contracts` + `packages/providers`**, matching openspur/v2multi layout — **not** toward a vague `eros-runtime` as the final name.
5. **Option B (`packages/eros-runtime`)** may be used **only** as a short-lived rename for portability **if** the team explicitly labels it **“local production stub”** and plans a rename/split to **production-api** + **contracts** before cloud cutover.

### 6.2 Recommended directory structure (target)

```text
super_agent/   (or future merged openspur repo)
├── plugin/
│   └── eros/                      # Claude-only (assignment bundle)
│       ├── .claude-plugin/plugin.json
│       ├── .mcp.json              # HTTP → Production API MCP; env placeholders only
│       ├── agents/
│       ├── commands/
│       ├── skills/
│       └── hooks/                 # when needed
│
├── packages/
│   ├── contracts/                 # Zod schemas + contract tests (assignment §C.2)
│   └── providers/                 # nano-banana, gpt-image, … (assignment §D.3)
│
├── apps/
│   └── production/                # Production API service (assignment §A)
│       ├── MCP listener (stdio/HTTP)
│       ├── REST / job worker
│       ├── lookdev.ts, production.ts MCP tool handlers
│       ├── Postgres eros_v2
│       └── vendor keys (env only)
│
├── fixtures/                      # Test world bibles (dev)
├── scripts/                       # Operator tooling (not in plugin)
├── tests/
└── outputs/ or API working dir    # Dev working files (not Asset Manager)
```

**Current repo interim mapping (no move yet):**

| Target | Today |
| --- | --- |
| `plugin/eros/` | `plugin/eros/` |
| `packages/contracts` | `src/schemas.ts` (to extract) |
| `packages/providers` | `src/providers/` |
| `apps/production` | **Entire** `src/` minus pure plugin docs |
| Asset Manager | `outputs/` + future upload API |

### 6.3 Shared contracts placement

- Extract from `src/schemas.ts` into `packages/contracts` **before** Production API hardening.
- Plugin skills **reference schema names**, not duplicate shapes.
- Contract tests in CI (assignment §F).

### 6.4 MCP configuration and lifecycle (recommended)

```text
┌─────────────────────────────────────────────────────────────────────────┐
│  Human / daily Claude Code session                                       │
│  plugin/eros/.mcp.json  ──►  EROS_MCP_URL (Production API or local dev) │
│  Tools: full production surface + QC                                     │
└─────────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────────┐
│  Automated Opus image QC (KEEP existing flow)                          │
│  Node harness: startEphemeralQcMcpHttp(same eros-qc-mcp module)          │
│  prepareQcSessionDir → scratch mcp.json (URL + token for this session) │
│  --strict-mcp-config  +  staged plugin (qc-reviewer only, NO .mcp.json)  │
│  Same server implementation, NOT a second MCP codebase                 │
└─────────────────────────────────────────────────────────────────────────┘
```

| Rule | Detail |
| --- | --- |
| **Add** `plugin/eros/.mcp.json` | Mirror v2multi: `type: http`, `${EROS_MCP_URL}`, `Bearer ${EROS_TOKEN}` — default localhost only in **comment/docs**, not secrets. |
| **Server key** | Plan alignment: production name `eros`; today’s `eros_qc` is a **subset alias** — converge tool names under one server in Production API, document `get_qc_picture` extension. |
| **Ephemeral flow** | **Retain** — matches v2multi child-session pattern. |
| **Security** | Token issued per session or by API; never commit tokens; plugin only references env vars. |

### 6.5 Asset Manager integration

| Layer | Role |
| --- | --- |
| Asset Manager | Canonical `asset_id`, `gcs_path`, signed URLs (assignment asset reference shape) |
| Production API | `local_files` working copies, ffmpeg, job temp |
| This repo today | `FileAssetStore` under `EROS_OUTPUT_ROOT` — **dev stand-in** only |

Hand-off: every picture → Asset Manager via Rishi’s upload API (assignment §D.5); **not** implemented here.

### 6.6 Runtime dependency and installation model

| Mode | Plugin | Server | Data |
| --- | --- | --- | --- |
| **Dev (today)** | `claude --plugin-dir ./plugin/eros` | `npm run eros` from repo; MCP QC via harness | `outputs/` |
| **Target** | Marketplace install `eros` | Hosted Production API + MCP URL in user env | Asset Manager + API `local_files` |
| **Transitional npm** | Plugin unchanged | `@eros/production-api` or local `node apps/production` | `EROS_OUTPUT_ROOT` |

---

## 7. Migration implications (next safe steps — no execution)

| Step | Action | Risk |
| --- | --- | --- |
| 1 | Add `plugin/eros/.mcp.json` (placeholders only) + document `EROS_MCP_URL` for local dev server | Low — does not remove ephemeral flow |
| 2 | Add `packages/contracts` — move schemas incrementally with contract tests | Medium |
| 3 | **D0** path resolver: `pluginRoot`, `serverRoot`, `outputRoot`, `fixturesRoot` | Low |
| 4 | Rename/package **production stub** as `apps/production` or `packages/production-api` — **not** `eros-runtime` as final | Medium |
| 5 | Wire lookdev tools through MCP on API (replace direct `src/tools/lookdev.ts` calls from Claude path) | High — functional change |
| 6 | Postgres + Asset Manager | Platform milestone |

**Defer / revise Phase C migration plan:** Replace “create `packages/eros-runtime`” with “extract `packages/contracts` + plan `production-api` package”; treat D1 `git mv src` only if target directory name reflects **production-api**, not generic runtime.

---

## 8. Phase D0 decision

### 8.1 Is the current D0 path resolver design still appropriate?

**Yes, with revised boundaries and naming.**

D0 should **not** assume `packages/eros-runtime`. It should introduce a small path API used by server code, scripts, and Opus session prep:

| Boundary | Env / API | Purpose |
| --- | --- | --- |
| **Repository / server root** | `EROS_REPO_ROOT` or `resolveServerRoot()` | Locate `fixtures/`, `.env`, default `src/` (later `apps/production`) |
| **Plugin root** | `EROS_PLUGIN_DIR` default `{repoRoot}/plugin/eros` | Staging qc-reviewer; `claude plugin validate` path |
| **Working data** | `EROS_OUTPUT_ROOT` (existing) | Local stand-in for API working files — **not** Asset Manager |
| **Fixtures** | `EROS_FIXTURES_ROOT` optional | Tests and CLI `--fixture` |
| **Asset Manager** | *(none local)* | Document that canonical assets are external in target arch |

```ts
// Conceptual — implement in D0 at src/paths.ts (location TBD)
export interface ErosPaths {
  repoRoot: string;
  pluginDir: string;
  serverRoot: string;   // today: join(repoRoot, "src")
  outputRoot: string;
  fixturesRoot: string;
}
```

**Why:** Satisfies assignment separation **conceptually** before physical packages exist; avoids coupling plugin path to `process.cwd()` only.

### 8.2 Do not execute D0 in this task

---

## 9. Integrity statement (this task)

| Constraint | Status |
| --- | --- |
| `src/` moved | **No** |
| `packages/eros-runtime` created | **No** |
| Second plugin / MCP server | **No** |
| Ephemeral Opus MCP removed | **No** |
| Paid Claude / image generation | **No** |
| Historical assets, QC, G1, costs | **Unchanged** |
| Ports 4173, 4183, tunnel, gallery | **Untouched** |
| Secrets exposed | **No** |

---

## 10. Related documents to update after review

- [EROS_PHASE_C_RUNTIME_PACKAGING_DESIGN.md](./EROS_PHASE_C_RUNTIME_PACKAGING_DESIGN.md) — supersede Option B recommendation with this alignment doc where they conflict.
- [EROS_PHASE_C_MIGRATION_PLAN.md](./EROS_PHASE_C_MIGRATION_PLAN.md) — retarget D1 from `eros-runtime` to `contracts` + `production-api` phasing.
- [../architecture/EROS_UNIFIED_PLUGIN_MAP.md](../architecture/EROS_UNIFIED_PLUGIN_MAP.md) — diagram updated to show target vs current.