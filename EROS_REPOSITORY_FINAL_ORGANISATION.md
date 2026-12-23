# EROS repository final organisation (Option C)

**Date:** 2025-12-18

## Top-level layout (implemented)

```text
super_agent/
├── plugin/eros/              # Unified Claude plugin
├── packages/contracts/       # @eros/contracts (shared Zod)
├── apps/production/          # Production API (@eros/production-api)
│   └── src/                  # Former root src/
├── src/ → apps/production/src   # Compatibility symlink
├── scripts/
│   ├── batch/                # Re-QC batch prep & execute
│   ├── qc/                   # QC pilots & one-off reeval
│   ├── gallery/              # Cloudflare gallery export
│   ├── dev/                  # Dashboard, studio helpers
│   ├── validate/             # Preflight scripts
│   ├── migration/            # Reserved for future moves
│   ├── _dispatch.ts          # Legacy path forwarder
│   └── *.ts wrappers           # Old paths → subdirs
├── tests/                    # unit/ + integration/
├── docs/                     # architecture/, reports/, providers/
├── fixtures/                 # Project JSON (e.g. the-last-letter)
├── outputs/                  # Working production assets & QC batches
├── data/                     # Pricing, local ledger inputs
├── models/                   # Local model assets if any
├── runtime/                  # Runtime helpers
└── package.json              # Workspaces + npm run eros / test / reqc:dry
```

`packages/providers/` — **not** created (no cross-package provider consumer yet).

## Scripts

Physical categorisation completed with **compatibility** entry points at former flat paths (`scripts/claude-opus-reqc-execute.ts`, `scripts/tll-target-assets.ts` re-export, etc.). See `scripts/README.md`.

## Tests

- `tests/unit/*.test.ts` — modules, contracts, paths, QC selection, plugin-adjacent helpers.
- `tests/integration/*.test.ts` — TLL mocked E2E, FRAME_PATCH, workflow transitions.
- **354** tests — baseline maintained.

## Documentation

- Architecture: `docs/architecture/EROS_UNIFIED_PLUGIN_MAP.md`, `EROS_IMAGE_WORKFLOW_VERIFIED.md` (updated for Option C).
- Migration reports: root `EROS_D1_*` … `EROS_D5_*`, this file, `EROS_TLL_25_IMAGE_OPUS_REQC_READINESS.md`.
- Historical QC/generation reports remain under `docs/reports/` (superseded plans marked in place, not deleted).

## Generated vs reference data

| Kind | Location |
| --- | --- |
| TLL production assets | `outputs/THE_LAST_LETTER/assets/` |
| QC submissions (historical) | `outputs/THE_LAST_LETTER/qc-submissions/` |
| New re-QC dry-run only | `outputs/THE_LAST_LETTER/claude-opus-reqc/tll_v2_simple_reqc_dry_*` |
| Fixtures / bible | `fixtures/the-last-letter/` |
| Source PDFs / reference ZIPs | Separate from `outputs/` (repo reference archives) |
| Logs | `logs/` when used; batch logs under batch dirs |

## Plugin skills

Organised by functional area under `plugin/eros/skills/` (character, reference, expressions, QC judgement, etc.), not by owner.