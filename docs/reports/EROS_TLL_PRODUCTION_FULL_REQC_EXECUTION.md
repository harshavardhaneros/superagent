# THE LAST LETTER — production full re-QC execution

**Production execution ID:** `tll_production_2026-12-18`  
**Production live batch (append-only):** `tll_production_full_reqc_2026-12-18_live`  
**Preserved historical batches:** `tll_v2_simple_reqc_live_2026-12-18_prep`, `tll_full_25_opus_reqc_v2_2026-12-18_live`, `tll_repair_campaign_2026-12-18_audit`

## Scope

- **25/25** original inventory assets from dry manifest `tll_full_25_opus_reqc_v2_2026-12-18` re-reviewed with runtime checklists (`character_design_v2_simple`, `reference_view_v2_simple`, expression `v2_simple`) via `resolveTaskQcMetadata`.
- Model **claude-opus-5-5**, login auth, `persistAssetQc: false`, canonical design identity `EROS_QC_CANONICAL_DESIGN_IDENTITY=1`.
- Scar repair smoke **not** repeated.

## Execution

| Step | Script / artifact | Result |
|------|-------------------|--------|
| Batch run | `scripts/production/tll-production-full-reqc-execute.ts` | First pass 15/25 `ok` (stale-lineage blocker) |
| Stale fix | `allowStaleLineage` when `persistAssetQc: false` | Enables append-only Opus on `lineage=stale` originals without G1 / `qc.json` mutation |
| Retry | `scripts/production/tll-production-reqc-retry-failed.ts` | **10/10** completed after fix |
| Final state | `claude-opus-reqc/tll_production_full_reqc_2026-12-18_live/live/*.json` | **25/25** `ok: true` |

## Verdict counts (production batch Opus only)

| Metric | Count |
|--------|------:|
| Pass | 13 |
| Fail | 12 |
| Blocked / no submission | 0 |

## Append-only adjudications (no new Opus)

| Asset | Historical Opus | Adjudicated | Basis |
|-------|-----------------|-------------|-------|
| `ast_1f319809-cd33-4cbf-bdf0-306d2e1aa4b6` | fail | **pass** | Independent visual audit — true Arjun profile |
| `ast_829d4081-6ee7-423c-93dd-2750863349d9` | fail | **pass** | Independent visual audit — usable three-quarter |

Stored in `outputs/THE_LAST_LETTER/production-executions/tll_production_2026-12-18/adjudications.json`. Historical submissions remain visible under `tll_full_25_opus_reqc_v2_2026-12-18_live`.

## Human review (unchanged policy)

| Asset | Production Opus | Status |
|-------|-----------------|--------|
| `ast_251a555c-db75-4bf3-92ce-c37c45712663` | fail | **Human review** — uncertain three-quarter |
| `ast_c56c142d-0b6a-44b0-aac9-8a49b9995439` | fail | **Human review** — uncertain three-quarter |

## Stale-lineage root cause

Ten originals carry `lineage: "stale"` (downstream invalidation after design/repair lineage). `validateIndependentVerdict` previously treated stale as “asset changed,” so `record_qc_verdict` returned `The asset changed after the packet was built.` even when `sha256` / `inputsHash` matched. Batch re-QC with `persistAssetQc: false` now sets `allowStaleLineage: true` on the MCP path (`src/qc/independent.ts`, `src/mcp/eros-qc-mcp.ts`, `src/qc/claude-code/run-opus-image-qc.ts`).

## Cost (production re-QC only)

- **Total provider-reported Opus:** **$2.794583** (`cost-accounting.json` in production live batch dir).
- Includes failed-session spend on first pass + successful retries; historical batch costs unchanged.

## Integrity

- Original PNGs and hashes untouched.
- Historical `qc-verdict-submissions` and live JSON under prior batch IDs preserved.
- New submissions tagged `batchId: tll_production_full_reqc_2026-12-18_live`.