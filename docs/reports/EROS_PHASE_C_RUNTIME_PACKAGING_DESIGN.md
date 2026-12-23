# EROS Phase C — Runtime packaging design (Option C)

**Repository:** `/devwork/harsha/super_agent`  
**Status:** Option C adopted — **D0 implemented**; **D1+ not executed**  
**Authority:** [EROS_HARSHA_ASSIGNMENT_ARCHITECTURE_ALIGNMENT.md](./EROS_HARSHA_ASSIGNMENT_ARCHITECTURE_ALIGNMENT.md)  
**Supersedes:** `packages/eros-runtime/` proposal (withdrawn)

## 1. Approved architecture (Option C)

```text
plugin/eros/              Unified Claude plugin (skills, commands, agents, hooks, .mcp.json)
packages/contracts/       Shared Zod schemas + contract tests (assignment §C.2)
apps/production/          Production API service (target home of today’s root src/)
Asset Manager             External GCS service (not in this repo)
```

| Component | Responsibility | Secrets |
| --- | --- | --- |
| **Plugin** | Claude-facing instructions and MCP **client** config | None |
| **Contracts** | Cross-surface data shapes | None |
| **Production API** | Vendors, ledger, queue, MCP **server**, working files, DB | Server env only |
| **Asset Manager** | Canonical `asset_id` / GCS paths | Service credentials |
| **`outputs/` / `EROS_OUTPUT_ROOT`** | Local **working** storage stand-in | N/A (dev) |

Root `src/` is the **local Production API stub** until **D3** moves it under `apps/production/`.

## 2. Validation baseline (unchanged from prior Phase C pass)

| Check | Result |
| --- | --- |
| Unit tests | 261/261 (pre-D0); re-run after D0 |
| `npm run typecheck` | 0 errors (pre-D0) |
| Integration | 12 known failures (v2_simple mock harness) — not packaging |

## 3. Plugin MCP configuration (designed — D4 hardening)

### 3.1 Static `plugin/eros/.mcp.json`

Added per assignment (env placeholders only):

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

| Requirement | How met |
| --- | --- |
| Production API endpoint | `EROS_MCP_URL` — **no committed production URL** |
| Auth | `EROS_TOKEN` from environment — **never in git** |
| One server | Single `eros` entry points at Production API deployment |
| Local default | `localhost:8820` matches v2multi **dev convention** only |

**Unresolved until deployed API:** production URL, token issuance, and full MCP tool surface (`lookdev`, `production`, not only QC) on the hosted listener. QC subset today lives in `src/mcp/eros-qc-mcp.ts`.

### 3.2 Ephemeral Opus QC (preserved)

| Aspect | Behavior |
| --- | --- |
| Implementation | Same module `eros-qc-mcp.ts` via `ephemeral-qc-mcp-http.ts` |
| Config | Scratch `mcp.json` from `mcpConfigJson()` — server key **`eros_qc`**, session URL/token |
| Child session | `--strict-mcp-config` + staged plugin **without** copying `.mcp.json` |
| Competing servers? | **No** — one codebase; human plugin uses client config `eros`; harness uses `eros_qc` alias to same tools on ephemeral port |

**D4 task:** align Production API listener server key and tool names with plugin `.mcp.json` (`eros`) while keeping harness compatibility.

## 4. Path resolver (D0 — implemented)

See [EROS_PHASE_D0_PATH_RESOLVER_IMPLEMENTATION.md](./EROS_PHASE_D0_PATH_RESOLVER_IMPLEMENTATION.md).

`src/paths.ts` exposes `resolveErosPaths()` / `erosPaths()` with `repoRoot`, `pluginDir`, `serverRoot`, `outputRoot`, `fixturesRoot`, `modelsRoot`, `referenceRoot`.

Environment precedence preserved:

- `EROS_REPO_ROOT`, `EROS_PLUGIN_DIR`, `EROS_OUTPUT_ROOT` (+ new optional `EROS_SERVER_ROOT`, `EROS_FIXTURES_ROOT`, `EROS_MODELS_ROOT`, `EROS_REFERENCE_ROOT`).

Working `outputRoot` is **not** Asset Manager; documented in path API.

## 5. `src/` → `apps/production/` module map (planning only)

| Current `src/` | Future `apps/production/` | Notes |
| --- | --- | --- |
| `cli/` | `src/cli/` | `eros` entry |
| `mcp/` | `src/mcp/` | MCP server |
| `providers/` | `src/providers/` | Nano Banana → `packages/providers` later |
| `qc/` | `src/qc/` | QC + Opus orchestration |
| `workflows/` | `src/workflows/` | Job-style orchestration |
| `storage/` | `src/storage/` | Working files until Asset Manager API |
| `cost/` | `src/cost/` | Ledger stub → Postgres |
| `review/` | `src/review/` | Dev Studio-like UI (may split later) |
| `tools/lookdev.ts` | `src/tools/` | Becomes MCP handlers |
| `schemas.ts` | **moves to** `packages/contracts` (D1) | Not duplicated |
| `config.ts`, `paths.ts` | `src/config.ts`, `src/paths.ts` | Server config |
| `prompts/`, `look/`, `image/` | same relative | Generation pipeline |
| `money.ts` | same | Internal |

**Stays out of plugin:** all of the above.

## 6. Contracts extraction preview (D1)

From `src/schemas.ts` — **shared contracts** (extract):

- Deliverable / recipe enums, `projectFixtureSchema`, asset + QC report shapes, `builtPromptSchema`, `imageRequestSchema` / `imageResponseSchema`, approval, ledger-adjacent types referenced by MCP.

**Internal server types** (stay in production app initially):

- Checklist builder internals, repair-ladder store shapes used only in `src/qc/*`, dashboard DTOs in `src/review/*-data.ts`.

Contract tests gate D1 merges (assignment §F).

## 7. Migration phase summary

| Phase | Deliverable |
| --- | --- |
| **D0** | `src/paths.ts` + migrate repo-path `process.cwd()` usages ✅ |
| **D1** | `packages/contracts` from `schemas.ts` |
| **D2** | `apps/production` package.json, tsconfig, imports from `@eros/contracts` |
| **D3** | `git mv src/*` → `apps/production/src/*` |
| **D4** | Plugin `.mcp.json` + hosted MCP integration; Opus ephemeral unchanged |
| **D5** | Portability P1/P2 tests; deploy docs |

Detail: [EROS_PHASE_C_MIGRATION_PLAN.md](./EROS_PHASE_C_MIGRATION_PLAN.md).

## 8. Restrictions honored

No `src/` move, no `packages/eros-runtime`, no second plugin/MCP server, no paid calls, ports 4173/4183/tunnel untouched.