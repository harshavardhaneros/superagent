# EROS Phase C/D — Portability test plan (Option C)

**Architecture:** Unified plugin + `packages/contracts` + `apps/production` + external Asset Manager  
**D0:** Path resolver — enables P1 isolation tests

## 1. Gates by phase

| Phase | Required gates |
| --- | --- |
| **D0** | typecheck; unit tests; `paths.test.ts`; MCP import smoke; `claude plugin validate ./plugin/eros` |
| **D1** | + contract tests in `packages/contracts` |
| **D3** | + `EROS_SERVER_ROOT` points at `apps/production/src`; doctor CLI |
| **D4** | + plugin `.mcp.json` with env-only auth (manual MCP connect when API up) |
| **D5** | P1 simulated install; optional P2 plugin-only |

## 2. P0 — Monorepo baseline

```bash
npm run typecheck
node --experimental-strip-types --test tests/unit/*.test.ts
claude plugin validate ./plugin/eros
node --experimental-strip-types -e "import { resolveErosPaths } from './src/paths.ts'; console.log(resolveErosPaths({ validate: true }).repoRoot);"
node --experimental-strip-types -e "import { mcpConfigJson } from './src/mcp/eros-qc-mcp.ts'; console.log(mcpConfigJson());"
npm run eros -- doctor
```

| ID | Expected |
| --- | --- |
| P0-paths | `repoRoot` contains `plugin/eros` |
| P0-mcp | `eros_qc` key in scratch config |
| P0-plugin | Validator passes with `.mcp.json` |

## 3. P1 — Path isolation (post-D0)

| ID | Steps | Expected |
| --- | --- | --- |
| P1-1 | `cd /tmp` + `EROS_REPO_ROOT=/path/to/super_agent npm run eros -- doctor` | Resolves fixtures, plugin, outputs under repo |
| P1-2 | `EROS_OUTPUT_ROOT=/tmp/eros-work` | Writes only under temp |
| P1-3 | `EROS_PLUGIN_DIR` override | Opus staging reads override |

**Asset Manager:** P1 does **not** require GCS — confirm `outputRoot` is labeled working storage in logs/docs only.

## 4. P2 — Target production layout (post-D3/D5)

- Checkout without root `src/`; `apps/production/src` present.  
- `@eros/contracts` import from plugin docs / CLI.  
- Plugin install with `EROS_MCP_URL` aimed at hosted API.

## 5. MCP coexistence checks (D4)

| ID | Check |
| --- | --- |
| MCP-C1 | Plugin `.mcp.json` has no secrets |
| MCP-C2 | `prepareQcSessionDir` still writes scratch config with ephemeral URL |
| MCP-C3 | Only one `eros-qc-mcp.ts` implementation in tree |
| MCP-C4 | Staged Opus plugin omits `.mcp.json` copy (v2multi pattern) |

## 6. Integration test debt

Full `npm test`: **12 failures** (mock TLL / v2_simple) — **not** portability blockers; track separately.

## 7. Results log

Append runs to [EROS_PHASE_D0_PATH_RESOLVER_IMPLEMENTATION.md](./EROS_PHASE_D0_PATH_RESOLVER_IMPLEMENTATION.md) and `EROS_POST_MIGRATION_TEST_RESULTS.md`.