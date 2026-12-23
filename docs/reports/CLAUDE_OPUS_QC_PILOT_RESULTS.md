# Claude Opus QC pilot results

**Project:** THE_LAST_LETTER  
**Auth:** `EROS_CLAUDE_AUTH=login` (claude.ai team, **no API key**)  
**Model:** `claude-opus-5-5` (**LIVE** `resolvedModelId` on every session)  
**Budget cap:** USD 2.00 per pilot invocation  

---

## Authorization status

| Gate | Value |
|------|--------|
| `EROS_ALLOW_CLAUDE_CODE_QC=1` | set for pilot runs |
| `EROS_SEMANTIC_REVIEWER=claude_code_opus` | set for pilot runs |
| `persistAssetQc` | **false** (append-only `qc-verdict-submissions/` only) |
| `assets/*/qc.json` | **unchanged** (mtime 2026-12-16) |

---

## Cumulative spend (all pilot attempts 2026-12-17)

| Batch | Outcome | Claude `total_cost_usd` |
|-------|---------|-------------------------|
| `cop_…09-50-04` | Packet too large; no verdict | 0.274 |
| `cop_…09-51-42` | Packet too large; no verdict | 0.052 |
| `cop_…09-52-51` | False-positive `ok` (fixed); 1 expression submission | 0.463 |
| `cop_…09-55-30` | **1 recorded verdict**; ref sheet failed; stopped | 1.200 |

**Approximate cumulative:** **~USD 1.99** (estimate from Claude Code; not invoice).

---

## Authoritative LIVE batch (post image-delivery fix)

**Batch:** `cop_2026-12-17T09-55-30-836Z_98c4ad2c`  
**Output:** `outputs/THE_LAST_LETTER/claude-opus-qc-pilot/cop_2026-12-17T09-55-30-836Z_98c4ad2c/`

### 1. Character design — `ast_0c19519e-2b15-4ce3-856c-702e3e5f3847` (**LIVE** success)

| Field | Value |
|-------|--------|
| Sha256 | `c57e6e3cf6e4680243ba0a60bba42b89f0e680b31337b2cb0d2e66d94739c091` |
| Auth | login |
| Model | claude-opus-5-5 |
| MCP | `get_qc_packet`, `get_qc_picture`, `record_qc_verdict` → **ok** |
| Cost (session) | USD 0.460 |
| Evidence file | `qc-verdict-submissions/qcsub_1797501369510_ast_0c19.json` |
| Semantic verdict | **fail** (all semantic items `not_visible` — thumb too small / not rendered) |
| Workflow | **needs_person** |
| Technical QC | passed server-side in submission report |

### 2. Character reference sheet — `ast_1f319809-cd33-4cbf-bdf0-306d2e1aa4b6` (**LIVE** blocked)

| Field | Value |
|-------|--------|
| MCP | `get_qc_packet`, 2× `get_qc_picture`, 4× `record_qc_verdict` **refused** |
| Cost (session) | USD 0.740 |
| Blocker | Server validation: `requested_view_match` evidence / `not_visible` wording |
| Recorded submission | **none** from this batch |

### 3. Expression — `ast_240b11ee-f2ad-40b7-841f-20f6bbf351c6`

**Not run** in final batch (pilot stops when an asset returns `ok: false`).  
Earlier batch `cop_…09-52-51` produced submission `qcsub_1797501284784_ast_240b.json` (**LIVE**, partial semantic answers).

---

## MCP tools (**LIVE**)

Five tools on `eros_qc` HTTP server:

1. `get_qc_packet`
2. `get_qc_picture` (EROS adaptation for Claude inline limits)
3. `add_qc_answers`
4. `record_qc_verdict`
5. `record_qc_miss`

---

## Remaining issues (**BLOCKED** / follow-up)

1. **Thumb size vs visibility:** 128px PNG fits tool limits but is often insufficient for identity/expression QC at 864×1152 sources — need face crops and/or JPEG thumbs (~512px v2multi) without exceeding inline cap.
2. **`reference_view_v1`:** mandatory non-checkable rows + strict `not_visible` evidence — ref sheet pilot failed validation.
3. **Pilot loop:** stops on first `ok: false`; expression asset deferred.
4. **Cumulative budget:** further LIVE runs need explicit re-approval (~USD 0 already remaining of original **$2** total intent across all attempts).

---

## Verification labels

| Claim | Label |
|-------|--------|
| Login reused by child | **LIVE** |
| Opus model | **LIVE** |
| MCP tool discovery | **LIVE** |
| Images reached reviewer | **LIVE** (low resolution; reviewer reported limited visibility) |
| Validated verdict persisted | **LIVE** (1/3 in final batch; 1/3 earlier partial) |
| Full semantic pass on all three | **BLOCKED** |