# EROS Phase C → D — Migration plan (Option C)

**Status (superseded 2025-12-18):** D0–D5 **complete** for local Option C layout. See root `EROS_D1_*` … `EROS_D5_*` and `EROS_REPOSITORY_FINAL_ORGANISATION.md`. Historical plan retained for audit trail.  
**Architecture:** [EROS_HARSHA_ASSIGNMENT_ARCHITECTURE_ALIGNMENT.md](./EROS_HARSHA_ASSIGNMENT_ARCHITECTURE_ALIGNMENT.md)  
**Withdrawn target:** `packages/eros-runtime/` — **do not create**

## 1. Preconditions

- [x] Assignment alignment approved (Option C)  
- [x] D0 path resolver merged  
- [x] D1 contract extraction reviewed (`packages/contracts/`)  
- [x] Unit **354** pass; typecheck unchanged  
- [ ] No mutation of historical `outputs/**` QC, G1, costs  
- [ ] Ports **4173**, **4183**, Cloudflare tunnel unchanged during migration  

## 2. Phases (revised)

| Phase | Goal | Physical moves | Risk |
| --- | --- | --- | --- |
| **D0** | Central path resolver in `src/paths.ts` | None | Low — **complete** |
| **D1** | `packages/contracts` — extract shared Zod from `src/schemas.ts` | New package only; `src/schemas.ts` re-exports during transition | Medium |
| **D2** | Production API package boundary | Add `apps/production/package.json`, tsconfig, workspace; **empty shell OK** only as config — **no** fake duplicate of `src/` | Low–medium |
| **D3** | Move server implementation | `git mv src → apps/production/src` (except paths retained at root if needed) | High |
| **D4** | Plugin MCP + API integration | Harden `plugin/eros/.mcp.json`; Production API HTTP listener; **keep** Opus ephemeral flow | Medium |
| **D5** | Deployment + portability | CI gates, P1/P2 tests, script import updates | Medium |

**Dependency order:** D0 → D1 → D2 → D3 → D4 → D5. D4 can overlap D3 tail once MCP serves from `apps/production`.

## 3. D0 — complete

| Item | Location |
| --- | --- |
| Path API | `src/paths.ts` |
| Tests | `tests/unit/paths.test.ts` |
| Call sites | `session-profile.ts`, `config.ts`, `expression-vision-reeval-display.ts` |
| Report | [EROS_PHASE_D0_PATH_RESOLVER_IMPLEMENTATION.md](./EROS_PHASE_D0_PATH_RESOLVER_IMPLEMENTATION.md) |

## 4. D1 — `packages/contracts`

### 4.1 Extract (from `src/schemas.ts`)

| Schema / export | Contract? |
| --- | ---: |
| `DELIVERABLE_TYPES`, `deliverableTypeSchema`, `RECIPE_IDS`, `recipeIdSchema` | Yes |
| `projectFixtureSchema` and nested world-bible entities | Yes |
| `assetRecordSchema`, `qcReportSchema`, `qcAnswerRecordSchema` | Yes |
| `builtPromptSchema`, `imageRequestSchema`, `imageResponseSchema` | Yes |
| `approvalSchema`, `agentExecutionSchema` | Yes |
| Workflow input schemas (`characterDesignInputSchema`, …) | Yes |
| `qcVerdictSchema`, `qcAnswerSchema`, `referenceRoleSchema` | Yes |

### 4.2 Remain internal (initially)

| Area | Reason |
| --- | --- |
| `src/review/*-data.ts` dashboard payloads | UI-specific, not assignment MCP contracts |
| Deep QC checklist item types | Server enforcement detail |
| Claude session scratch types | Harness-only |

### 4.3 Steps

1. `mkdir packages/contracts` + `package.json` (`@eros/contracts`).  
2. Move shared schemas; add `contract.test.ts` round-trips.  
3. `src/schemas.ts` → `export * from "@eros/contracts"` (or relative path pre-workspace).  
4. Grep `from "../schemas.ts"` — no duplicate zod definitions.

### 4.4 Rollback

Delete `packages/contracts`; restore single `src/schemas.ts` from git.

## 5. D2 — Production API package shell

1. Root `package.json` workspaces: `["packages/*", "apps/*"]`.  
2. `apps/production/package.json` — name `@eros/production-api`, depends on `@eros/contracts`.  
3. **Do not** populate `apps/production/src` until D3 — only metadata and tsconfig paths.  
4. Set `EROS_SERVER_ROOT` default in docs to future `apps/production/src`.

### Rollback

Remove workspace entries; keep `src/` as sole server root.

## 6. D3 — `src/` → `apps/production/src`

| Current | After |
| --- | --- |
| `src/**/*.ts` | `apps/production/src/**/*.ts` |
| `npm run eros` | `node --experimental-strip-types apps/production/src/cli/main.ts` |
| `scripts/../src/` | `../apps/production/src/` or `@eros/production-api` |
| `tests/../../src/` | package import |
| `EROS_SERVER_ROOT` default | `{repoRoot}/apps/production/src` |

### Import changes

- All `from "../../src/..."` in tests → `@eros/production-api/...` or relative to apps path.  
- `src/paths.ts` → update default `serverRoot` to `apps/production/src`.  
- Plugin skills: continue to reference paths in prose until CLI stable.

### Rollback

`git mv apps/production/src src`; revert package.json scripts.

## 7. D4 — MCP integration

| Task | Detail |
| --- | --- |
| Plugin | `plugin/eros/.mcp.json` (present) — document `EROS_MCP_URL` / `EROS_TOKEN` for operators |
| Production API | Long-lived HTTP `/mcp` on deployed service (port 8820 dev convention) |
| Opus QC | **No removal** of `ephemeral-qc-mcp-http.ts` or scratch `mcp.json` |
| Server key | Converge `eros` (plugin) and `eros_qc` (harness) tool namespaces under one deployment |

### Rollback

Revert plugin `.mcp.json`; harness-only MCP for QC.

## 8. D5 — Portability + scripts

- Execute [EROS_PHASE_C_PORTABILITY_TEST_PLAN.md](./EROS_PHASE_C_PORTABILITY_TEST_PLAN.md) P1+.  
- Reorganize `scripts/` subdirs (optional) with compat shims.  
- `claude plugin validate ./plugin/eros`

## 9. Validation commands (each phase)

```bash
npm run typecheck
node --experimental-strip-types --test tests/unit/*.test.ts
claude plugin validate ./plugin/eros
npm run eros -- doctor   # after D3 path update
node --experimental-strip-types -e "import { mcpConfigJson } from './src/mcp/eros-qc-mcp.ts'; console.log(Object.keys(mcpConfigJson().mcpServers));"
```

**Not run in migration:** paid Opus QC, image generation, historical batch re-export.

## 10. Environment variables (path + MCP)

| Variable | Phase | Meaning |
| --- | --- | --- |
| `EROS_REPO_ROOT` | D0 | Monorepo root |
| `EROS_PLUGIN_DIR` | D0 | Unified plugin |
| `EROS_OUTPUT_ROOT` | D0 | Working files (not Asset Manager) |
| `EROS_SERVER_ROOT` | D2+ | Production API sources (`src` → `apps/production/src`) |
| `EROS_FIXTURES_ROOT` | D0 | Fixtures |
| `EROS_MODELS_ROOT` | D0 | Local weights |
| `EROS_REFERENCE_ROOT` | D0 | `.reference` archives |
| `EROS_MCP_URL` | D4 | Production API MCP HTTP URL |
| `EROS_TOKEN` | D4 | Bearer for MCP (session or API-issued) |