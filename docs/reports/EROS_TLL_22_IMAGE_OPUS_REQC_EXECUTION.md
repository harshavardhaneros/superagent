# EROS — TLL 22-image Opus re-QC execution

**Date:** 2026-12-18  
**Status:** **Complete** — 22/22 Opus reviews executed  
**Authentication:** Claude Code **`login`** (`EROS_CLAUDE_AUTH=login`, team org; email not stored in this report)  
**Model:** `claude-opus-5-5` (resolved on every session)

## Services isolation

| Service | Port | PID | Action |
| --- | ---: | ---: | --- |
| TLL Studio | 4173 | 2897363 | **Not modified** |
| Legacy Claude QC dashboard | 4183 | 2758637 | **Not modified** |
| Legacy tunnel | 4185 | 2897380 | **Not modified** |
| **New TLL v2 re-QC dashboard** | 4210 | 3041500 | **Not restarted** (same process; reads fresh live JSON per request for counts) |
| **New Quick Tunnel** | →4210 | 3083367 | **Not modified** |

## Commands

```bash
# Smoke (1 image)
EROS_ALLOW_CLAUDE_CODE_QC=1 EROS_CLAUDE_AUTH=login \
  node --experimental-strip-types scripts/batch/tll-v22-opus-reqc-execute.ts --max-assets 1

# Full batch (skips assets with existing ok=true live record)
EROS_ALLOW_CLAUDE_CODE_QC=1 EROS_CLAUDE_AUTH=login \
  node --experimental-strip-types scripts/batch/tll-v22-opus-reqc-execute.ts
```

**Live batch ID:** `tll_v2_simple_reqc_live_2026-12-18_prep`  
**Dry manifest:** `outputs/THE_LAST_LETTER/claude-opus-reqc/tll_v2_simple_reqc_dry_2026-12-18T06-54-47-074Z_fad687de/batch-manifest.json`

## Smoke test (first eligible)

- Asset: `ast_7fc24432-6ce5-405a-bea2-bdc8b6b98709` (Arjun design)
- MCP tools: `get_qc_packet`, `get_qc_picture` ×2, `record_qc_verdict:ok`
- Checklist: `character_design_v2_simple`
- Verdict: **pass** / workflow **clear**
- Provider cost: USD **0.137949** (`claude_code_total_cost_usd`)

## Full batch

| Metric | Value |
| --- | ---: |
| Attempted | 22 |
| Opus sessions OK | 22 |
| Failed sessions | 0 |
| Excluded (not sent) | 3 |

**Accounting file:** `outputs/THE_LAST_LETTER/claude-opus-reqc/tll_v2_simple_reqc_live_2026-12-18_prep/cost-accounting.json`

**Tracking cap:** USD 5000 ledger (coordination only — **not** a stop cap for this task).

## Errors

None — all 22 Claude sessions completed with `ok: true` and persisted submissions.