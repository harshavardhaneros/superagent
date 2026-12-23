# EROS Phase D0 — Central path resolver

**Date:** 2026-12-18  
**Status:** Implemented  
**Architecture:** Option C — [EROS_HARSHA_ASSIGNMENT_ARCHITECTURE_ALIGNMENT.md](./EROS_HARSHA_ASSIGNMENT_ARCHITECTURE_ALIGNMENT.md)

## 1. API

**Module:** `src/paths.ts`

| Export | Purpose |
| --- | --- |
| `ErosPaths` | Typed struct of all roots |
| `ErosPathError` | Validation / discovery errors |
| `discoverRepoRoot(env?)` | `EROS_REPO_ROOT` or walk from module URL to `plugin/eros/.claude-plugin/plugin.json` |
| `resolveErosPaths({ env?, validate? })` | Full resolution |
| `erosPaths()` | Cached singleton for process lifetime |
| `normalizeWorkingOutputRoot(repoRoot, raw)` | Working storage path (not Asset Manager) |
| `resetErosPathsCacheForTests()` | Test isolation |

### 1.1 Fields and defaults

| Field | Default | Override env |
| --- | --- | --- |
| `repoRoot` | Discovered | `EROS_REPO_ROOT` |
| `pluginDir` | `{repoRoot}/plugin/eros` | `EROS_PLUGIN_DIR` |
| `serverRoot` | `{repoRoot}/src` | `EROS_SERVER_ROOT` (future: `apps/production/src`) |
| `outputRoot` | `{repoRoot}/outputs` | `EROS_OUTPUT_ROOT` (relative → repo-anchored) |
| `fixturesRoot` | `{repoRoot}/fixtures` | `EROS_FIXTURES_ROOT` |
| `modelsRoot` | `{repoRoot}/models` | `EROS_MODELS_ROOT` |
| `referenceRoot` | `{repoRoot}/.reference` | `EROS_REFERENCE_ROOT` |

### 1.2 Environment precedence

- **`EROS_OUTPUT_ROOT`:** `loadConfig()` uses `env` then `.env` file via existing `read()` merge, then `normalizeWorkingOutputRoot` — **preserves** prior meaning of the variable; relative paths are now **repo-anchored** (not `cwd`) when using `erosPaths()` / `loadConfig`, reducing accidental CWD dependence.
- **`EROS_REPO_ROOT` / `EROS_PLUGIN_DIR`:** unchanged semantics, explicit overrides win.
- **No secrets** logged or read by path module.

## 2. Migrated call sites

| File | Change |
| --- | --- |
| `src/qc/claude-code/session-profile.ts` | `pluginDir()` from `erosPaths()` |
| `src/config.ts` | `.env` at `{repoRoot}/.env`; `outputRoot` via `normalizeWorkingOutputRoot` + `read("EROS_OUTPUT_ROOT")` |
| `src/review/expression-vision-reeval-display.ts` | Fallback batch dir under `erosPaths().outputRoot` |

## 3. Intentional remaining `process.cwd()` uses

| Location | Reason |
| --- | --- |
| `tests/unit/ledger-hardening.test.ts` | Child `spawn` **caller CWD** |
| `tests/unit/pre-paid-safety.test.ts` | Child `spawn` **caller CWD** |
| `node_modules/`, `runtime/llama-cpp-cpu/` | Third-party — ignore |

Repo `src/` has **no** remaining `process.cwd()` after D0.

## 4. Tests and validation (record after run)

| Command | Before D0 | After D0 |
| --- | --- | --- |
| `npm run typecheck` | 0 errors | **0 errors** |
| `node --test tests/unit/*.test.ts` | 261 pass | **266 pass** (+5 `paths.test.ts`) |
| `npm test` (full) | 326 pass / 12 fail integration | **331 pass / 12 fail** (integration only; unchanged failures) |
| `claude plugin validate ./plugin/eros` | pass | **pass** (lists `mcpServers.eros`; directory warnings LICENSE/privacy unchanged) |
| MCP smoke | — | `mcpConfigJson()` keys: `["eros_qc"]` (harness alias) |

## 5. D1 readiness

**Yes**, D1 can begin after:

- [ ] This table filled with green typecheck + unit run  
- [ ] Reviewer confirms relative `outputs` repo-anchoring acceptable for all operators  

D1 does **not** require `apps/production/` directory yet.

## 6. Asset Manager distinction

`outputRoot` is documented and implemented as **Production API working storage**. External Asset Manager canonical paths are **out of scope** for `ErosPaths` until upload API integration (D4/D5).