# EROS D3 — Controlled runtime migration

**Date:** 2025-12-18  
**Status:** Complete with backward-compat symlink

## Actions

1. Moved implementation tree: `src/` → `apps/production/src/` (git mv where available).
2. Added workspace package `apps/production` (`@eros/production-api`, depends on `@eros/contracts`).
3. Root `package.json` workspaces: `packages/*`, `apps/production`; CLI entry: `apps/production/src/cli/main.ts`.
4. **Compatibility:** repository root `src/` → symlink to `apps/production/src` so existing `../../src/...` imports in tests and scripts keep working without a 354-test import sweep.
5. Updated `apps/production/src/paths.ts`: default `serverRoot` resolves to `apps/production/src` when `EROS_SERVER_ROOT` unset.
6. Updated `tests/unit/paths.test.ts` for Option C layout.

## Preserved behavior

- Single Production API implementation (no fork).
- Single MCP implementation (`mcp/eros-qc-mcp.ts`).
- Claude Opus ephemeral reviewer flow (`session-profile.ts`, `ephemeral-qc-mcp-http.ts`).
- Nano Banana 3 configuration and budget gates.
- QC checklist semantics and task-specific v2_simple paths.
- Asset IDs, lineage, and `outputs/` layout.
- Historical QC submissions (append-only); no mutation in this migration.

## Not removed

- Root `src/` symlink remains until all callers explicitly use `apps/production/src` or package exports.
- Legacy script paths at `scripts/*.ts` forward to `scripts/{batch,qc,gallery,dev,validate}/` via `_dispatch.ts` or re-exports.

## Regression

`npm test` → **354/354 pass**.

## Checkpoints

Migration is file-level; no destructive deletion of the old path until symlink is dropped in a future phase.