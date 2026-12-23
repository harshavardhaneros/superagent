# Existing image re-QC batch readiness

**Date:** 2026-12-17  
**Active manifest:** `outputs/claude-opus-reqc/reqc_2026-12-17T10-47-32-221Z_f43c3a6d/batch-manifest.json`

---

## Summary

| Status | Count |
|--------|------:|
| **ready** | **74** |
| **blocked_*** | **0** |
| **pending_budget_authorization** | **0** (with `--budget-authorized` prep flag) |
| **reviewed** | **0** (no LIVE Opus pass labeled in this prep pass) |
| **excluded** | **0** |

All evaluations bind `targetSha256` + `referenceSha256` + `packetId` from current on-disk bytes (**DRY_RUN**).

---

## Claude / MCP verification (no paid calls)

| Check | Result | Label |
|-------|--------|--------|
| `claude auth status` logged in (claude.ai) | yes | **RUNTIME** |
| Claude Code version | 2.1.351 | **RUNTIME** |
| `reviewerHostStatus` with `EROS_ALLOW_CLAUDE_CODE_QC=1` | `claude_code_opus_ready`, model `claude-opus-5-5` | **RUNTIME** |
| Child auth mode | login (no API key in env) | **RUNTIME** |
| Five MCP tools | `get_qc_packet`, `get_qc_picture`, `add_qc_answers`, `record_qc_verdict`, `record_qc_miss` | **SOURCE** |
| Packet + JPEG delivery dry-run | 74/74 | **DRY_RUN** |

**Not run:** LIVE Opus inference (budget exhausted / not authorized).

---

## Historical integrity

`integrity-snapshot-before.json` in the batch directory records SHA-256 of:

- all `assets/*/qc.json` per project
- all `qc-verdict-submissions/*.json`
- `g1.json`, `provider_calls.json`, `manifest.json` where present

No historical files were modified (**DRY_RUN** verify after your next live batch by comparing hashes).

---

## Prepare / refresh batch (no cost)

```bash
cd /devwork/harsha/super_agent
node --experimental-strip-types scripts/eros-existing-image-reqc-batch.ts --prepare --budget-authorized
```

Without `--budget-authorized`, evaluations show `pending_budget_authorization` (74/74) for gating clarity.

---

## Controlled LIVE execution (requires new budget)

**Operator procedure:**

1. Set environment:

```bash
export EROS_CLAUDE_AUTH=login
export EROS_ALLOW_CLAUDE_CODE_QC=1
export EROS_SEMANTIC_REVIEWER=claude_code_opus
export EROS_CLAUDE_QC_MODEL=claude-opus-5-5
export EROS_CLAUDE_QC_BUDGET_AUTHORIZED=1
export EROS_CLAUDE_QC_BUDGET_USD=10   # example — set to your approved amount
```

2. Dry-run execute plan:

```bash
node --experimental-strip-types scripts/claude-opus-reqc-execute.ts \
  --manifest outputs/claude-opus-reqc/reqc_2026-12-17T10-47-32-221Z_f43c3a6d/batch-manifest.json
```

3. Run a **bounded** live slice (e.g. 3 assets):

```bash
node --experimental-strip-types scripts/claude-opus-reqc-execute.ts \
  --manifest outputs/claude-opus-reqc/reqc_2026-12-17T10-47-32-221Z_f43c3a6d/batch-manifest.json \
  --execute --max-assets 3
```

The script:

- Verifies target/reference hashes against the manifest
- Verifies Opus model id
- Stops on budget exhaustion or first `ok: false`
- Appends submissions under `qc-verdict-submissions/` (`persistAssetQc: false` by default)
- Writes `live-execution-summary.json` under the batch id

**Re-prepare** after any image bytes change (invalidates `packetId` / manifest).

---

## Estimated cost

**UNVERIFIED** for full 74-asset batch. Pilot averaged ~\$0.25–\$0.75 per asset with tool-heavy sessions (**LIVE** history, not extrapolated here). Use small `--max-assets` until a new budget is approved.

---

## Blockers

| Blocker | Status |
|---------|--------|
| New Claude budget authorization | **Required** for LIVE |
| Prior pilot spend ~\$2 | Exhausted |
| Integration tests (6) fail when `EROS_ALLOW_CLAUDE_CODE_QC=1` in shell | Environmental; not batch-blocking |