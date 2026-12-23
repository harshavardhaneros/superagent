# EROS image QC — production readiness (Claude Opus + login)

**Date:** 2026-12-17 (post-login LIVE pilot)  
**Related:** `CLAUDE_CODE_LOGIN_RUNTIME_VERIFICATION.md`, `CLAUDE_OPUS_QC_PILOT_RESULTS.md`

---

## Ready (**LIVE** / **RUNTIME**)

| Capability | Status |
|------------|--------|
| Claude Code on VM + login (`EROS_CLAUDE_AUTH=login`) | **RUNTIME** |
| Child session reuses login (no API key) | **LIVE** |
| Opus `claude-opus-5-5` resolved at init | **LIVE** |
| Staged `eros:qc-reviewer` + ephemeral MCP | **RUNTIME** |
| MCP QC tools (5) | **LIVE** |
| Append-only `qc-verdict-submissions/` | **LIVE** |
| Default `defer_to_agent` when gates off | **RUNTIME** |
| Historical `qc.json` / G1 preserved in pilot | **RUNTIME** |
| Gemini generation unchanged | **RUNTIME** |

---

## Partially ready (**LIVE** with gaps)

| Gap | Detail |
|-----|--------|
| **Image delivery** | Split `get_qc_packet` + `get_qc_picture` works; **128px** thumbs fit Claude limits but often too small for real semantic QC — align with v2multi **512px** policy using JPEG or targeted face crops. |
| **Pilot completion** | **1/3** assets with validated Opus submission in final batch; **1/3** validation failures; **1/3** not executed in final run. |
| **Success detection** | Fixed: requires `record_qc_verdict:ok`, not tool call count. |
| **Cost** | ~**USD 2** consumed across debugging + pilot attempts (estimate). |

---

## Newly generated images (**SOURCE** + **RUNTIME**)

Lifecycle unchanged; semantic Opus only when authorized:

`generate → register → deterministic QC → (authorized) runOpusImageQc / workflow reviewer → MCP verdict → submission → optional persist`

- `workflows/run.ts` + `semantic-reviewer-config.ts` gates unchanged.
- `persistAssetQc: true` only in production writes (pilots used `false`).

---

## Re-evaluation of existing assets (**RUNTIME**)

| Requirement | Status |
|-------------|--------|
| Select asset by ID | Yes (`getQcPacketForAsset`, pilot script) |
| Fresh packet / packet_id | Yes (hash of content) |
| Separate evidence | Yes (`qc-verdict-submissions/`) |
| No overwrite `assets/*/qc.json` | Yes (pilot mode) |
| Controlled batch (not 25 auto) | Yes (`claude-opus-qc-pilot.ts` list) |

**Suggested operator batch** (after thumb/crop fix + budget approval):

```bash
export EROS_ALLOW_CLAUDE_CODE_QC=1 EROS_SEMANTIC_REVIEWER=claude_code_opus
export EROS_CLAUDE_AUTH=login EROS_CLAUDE_QC_MODEL=claude-opus-5-5
# extend PILOT_ASSETS or add a batch manifest script — do not auto-run all 25
```

---

## Not ready for production SLA

- Reliable **visual** semantic QC at full checklist quality without larger/cropped review images.
- Reference-sheet **`reference_view_v1`** pass rate without checklist/evidence tuning.
- Invoice-grade cost reconciliation (Claude Code `total_cost_usd` only).

---

## Recommendation

1. Improve MCP pictures: **face crops** via existing `faceHalves` + optional 512px JPEG for target/refs.
2. Re-run **authorized** pilot on remaining two assets (or full three) with **new** budget cap.
3. Keep **`defer_to_agent`** default until thumbs/crops verified on a second LIVE batch.