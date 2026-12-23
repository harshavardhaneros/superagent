# EROS D1 — Shared contracts migration

**Date:** 2025-12-18  
**Repository:** `/devwork/harsha/super_agent`  
**Status:** Complete (monolithic extract; semantics unchanged)

## Objective

Extract Zod schemas and shared API shapes used by the unified plugin, Production API, tests, and Studio clients into `packages/contracts/` without changing validation semantics.

## What moved

| Artifact | Location |
| --- | --- |
| Monolithic Zod module | `packages/contracts/src/schemas.ts` (source of truth) |
| Package entry | `packages/contracts/src/index.ts` |
| npm workspace package | `packages/contracts/package.json` (`@eros/contracts`) |

## Production API bridge

`apps/production/src/schemas.ts` re-exports the contracts package:

```typescript
export * from "../../../packages/contracts/src/index.ts";
```

This preserves every existing `import … from "../schemas.ts"` path inside Production API and every test/script import via the root `src/` symlink (`src` → `apps/production/src`).

## Public vs internal

Documented in `packages/contracts/README.md`. Summary:

- **Public (contracts):** project fixtures, asset records, deliverable types, workflow input schemas, QC report envelope shapes referenced by MCP tool IO.
- **Internal (Production API only):** checklist builders, repair ladders, ledger persistence, provider clients, Claude session profiles, generation prompt templates.

No vendor secrets were added to contracts.

## Tests added

- `tests/unit/contracts.test.ts` — fixture parse, deliverable enumeration, parity between contracts import and Production re-export.

## Backward compatibility

- Root `src/` symlink remains until all callers migrate to `@eros/contracts` or `apps/production/src` explicitly.
- No QC checklist definition or historical QC behavior was modified for D1.

## Regression

`npm test` → **354/354 pass** after D1 + D3 path updates.

## Follow-ups (non-blocking)

- Optional domain split of `schemas.ts` into `project.ts`, `assets.ts`, `qc.ts` when import graph stabilizes.
- `packages/providers/` deferred until a second consumer needs shared provider types.