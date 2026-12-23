# EROS Repository Migration Log

**Date:** 2026-12-18  
**Policy:** No moves of `src/`, `outputs/`, `fixtures/`, ports, tunnels, or historical QC data.

## Changes implemented

| File/directory | Old location | New location | Reason |
| --- | --- | --- | --- |
| Plugin README | (missing) | `plugin/eros/README.md` | Claude plugin validate + install docs |
| Architecture index | (missing) | `docs/architecture/README.md` | Stable entry point |
| Plugin runtime map | (missing) | `docs/architecture/EROS_UNIFIED_PLUGIN_MAP.md` | Clarify plugin vs `src/` |
| Scripts index | (missing) | `scripts/README.md` | Organise 33 scripts without breaking paths |
| Architecture audit | (missing) | `docs/reports/EROS_REPOSITORY_ARCHITECTURE_AUDIT.md` | This audit |
| Migration log | (missing) | `docs/reports/EROS_REPOSITORY_MIGRATION_LOG.md` | This file |
| Portability report | (missing) | `docs/reports/EROS_PLUGIN_PORTABILITY_VERIFICATION.md` | Honest packaging status |
| Test results | (missing) | `docs/reports/EROS_POST_MIGRATION_TEST_RESULTS.md` | Validation record |

## Explicitly not moved

| Path | Reason |
| --- | --- |
| `src/**` | 122 modules; all imports and `npm run eros` depend on root `src/` |
| `plugin/eros/skills` → merged into `src` | Skills are instructions; implementation stays single-sourced |
| `scripts/**` subdirectories | 33 scripts referenced by path in reports and operator habits |
| Root PDF/ZIP archives | Cited in multiple audit reports by filename |
| `outputs/**` | User assets and QC history |
| `runtime/llama-cpp-cpu/**` | Large build tree; unrelated to plugin loader |

## Rollback

`git checkout -- plugin/eros/README.md docs/architecture docs/reports/EROS_REPOSITORY_*.md docs/reports/EROS_PLUGIN_*.md docs/reports/EROS_POST_MIGRATION_*.md scripts/README.md`

No runtime behaviour changes to revert.