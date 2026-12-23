# EROS D5 — Independent installation and portability

**Date:** 2025-12-18  
**Scope:** Local deployment verification only (not cloud Production API / Asset Manager)

## Commands run

| Check | Result |
| --- | --- |
| `npm install` / workspaces | Root `package.json` workspaces `packages/*`, `apps/production` |
| `npm test` | **354/354 pass** |
| `npm run eros -- doctor` | OK — Nano Banana config, ledger paths resolved |
| `npm run reqc:dry` | New dry-run manifest written under `outputs/THE_LAST_LETTER/claude-opus-reqc/` (no Opus calls) |
| Production import from non-default cwd | `EROS_REPO_ROOT` set to absolute repo path resolves `paths.ts` (covered by unit tests) |

## Plugin loading

- Plugin tree is valid under `plugin/eros/` with `.claude-plugin/plugin.json` and `.mcp.json`.
- Loading requires Claude Code `--plugin-dir` pointing at `plugin/eros` **and** a reachable Production API MCP endpoint when using plugin MCP tools.

## MCP connectivity

- Module `apps/production/src/mcp/eros-qc-mcp.ts` imports cleanly under Node 22 with `--experimental-strip-types`.
- Live HTTP MCP listener not started in this migration task (no port changes to **4173** / **4183**).

## Claude Opus runtime (host)

`claudeOpusDryRuntime()` on this host at migration time:

- `ready: false` unless `EROS_ALLOW_CLAUDE_CODE_QC=1` **and** (`EROS_ANTHROPIC_API_KEY` or `EROS_CLAUDE_AUTH=login`).
- Dry-run manifest sets `liveExecutionEligible: false` for all 25 assets when runtime not ready; packet preparation uses `budgetAuthorized: true` + `claudeRuntimeReady: true` **only** to validate packets without paid calls.

## Contract imports

- Tests import via `src/schemas.ts` symlink → contracts re-export.
- Direct `@eros/contracts` package available for future clients.

## Distinction

| Verified locally | Not verified / not deployed |
| --- | --- |
| File layout, tests, CLI, dry-run manifests | Cloud Production API, GCS Asset Manager, managed MCP URL |

## Dashboard / gallery

- `scripts/start-claude-qc-dashboard.ts` compatibility wrapper → `scripts/dev/start-claude-qc-dashboard.ts`.
- Cloudflare tunnel / gallery scripts unchanged; ports **4173** and **4183** not modified.