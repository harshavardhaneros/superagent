# Claude Opus QC implementation report

**Date:** 2026-12-17 (updated after v2multi SRC audit)  
**Auth audit:** `V2MULTI_CLAUDE_AUTHENTICATION_AUDIT.md`  
**Source audit:** `V2MULTI_QC_LINE_BY_LINE_SOURCE_AUDIT.md`  
**Gap matrix:** `V2MULTI_QC_VS_EROS_GAP_ANALYSIS.md`

---

## Summary

EROS now implements the **v2multi independent reviewer pattern** for still-image semantic QC:

| Layer | Implementation |
|-------|----------------|
| Agent | `plugin/eros/agents/qc-reviewer.md` — **`model: claude-opus-5-5`**, MCP tools |
| Runtime | **Claude Code** child session (`src/qc/claude-code/run-opus-image-qc.ts`) |
| MCP | **`get_qc_packet`**, **`add_qc_answers`**, **`record_qc_verdict`**, **`record_qc_miss`** (`src/mcp/eros-qc-mcp.ts`, ephemeral HTTP) |
| Validation | `recordIndependentQcVerdict()` → `assessStoredImage()` |
| Mode | `EROS_SEMANTIC_REVIEWER=claude_code_opus` + `EROS_ALLOW_CLAUDE_CODE_QC=1` + live/`--confirm-paid` |
| Default unchanged | `defer_to_agent` when not authorized |

**Image generation** remains **Gemini Nano Banana** (`config.model`, `apiKey` untouched).

---

## Authentication (verified from v2multi)

- **Not API-key-only.** v2multi supports **`E2E_CLAUDE_AUTH=login`** (subscription sign-in, no `--bare`) or **`E2E_ANTHROPIC_API_KEY`** (api-key + `--bare` + isolated `CLAUDE_CONFIG_DIR`).
- EROS mirrors: **`EROS_CLAUDE_AUTH`**, **`EROS_ANTHROPIC_API_KEY`**, **`EROS_CLAUDE_BIN`**.
- Child env uses **allowlist inheritance** (not full parent env). See `src/qc/claude-code/auth.ts`.

**This host:** Claude CLI **not installed**; **no** API key or login — live Opus QC **blocked** until operator setup.

---

## Opus configuration

| Setting | Purpose |
|---------|---------|
| `EROS_CLAUDE_QC_MODEL` | Default **`claude-opus-5-5`**; allowed aliases in `src/qc/claude-code/opus-model.ts` |
| Init check | `assertOpusResolvedModel()` — **fails** if init `model` does not contain `opus` |
| Config ID | `claude_code_opus:<model>` in provenance / cache dedup |

No silent fallback to Fable/Sonnet/Gemini for semantic QC in this mode.

---

## Workflow (10 steps)

1. Asset eligible after persist + technical QC path in `workflows/run.ts`.
2. `getQcPacketForAsset` builds packet (checklists: design, reference view, expression `v2_simple`, costume, prop, location, scene key).
3. Ephemeral MCP HTTP server starts (`src/mcp/ephemeral-qc-mcp-http.ts`).
4. Claude Code spawns with staged plugin + `--model` Opus.
5. Agent reads qc-reviewer instructions (`plugin/eros/agents/qc-reviewer.md`).
6. **`get_qc_packet`** returns checklist + **`pictures[].data_base64`** (real bytes).
7. Opus judges checkable items (no generation prompt in packet).
8. **`record_qc_verdict`** → `recordIndependentQcVerdict()`.
9. Server validates hash, checklist version, evidence, mandatory items.
10. Append-only: `qc-verdict-submissions/`; optional `persistAssetQc` for production writes.

---

## Task-specific checklists

Authoritative registry: `src/qc/task-qc-registry.ts`, `checklist-v2.ts`, per-type builders (design, reference view, expression, costume, prop, location, scene key).

**Expression `v2_simple`:** `character_identity`, `requested_expression_present` only (no micro-expression items).

Answers: `pass` | `fail` | `not_visible`. Workflow state **`needs_person`** computed server-side.

---

## Deterministic / FFmpeg

- Still-image: `measureImage`, `probeStillImage`, `technical-v2.ts` (unchanged).
- v2multi `workers/ffmpeg.ts` / video QC **not** forced onto still-only paths.
- **FaceScorer:** unconfigured (`faceScorerFor` → not configured); no DeepFace weights.

---

## Cost / usage

Captured per session in `ClaudeStreamParser` / pilot JSON:

- `total_cost_usd` (Claude Code **estimate**, not invoice)
- `num_turns`, token fields when present on assistant messages
- `authenticationMethod`, `resolvedModelId`, `toolCalls`
- MCP tool names counted separately; **not** billed as extra model products without evidence

Pilot budget: **`PILOT_BUDGET_USD = 2`** in `run-opus-image-qc.ts`.

---

## Studio / operator

- `GET /api/semantic-qc/status` — host + auth capability (no secrets).
- `POST /api/semantic-qc/run` — **explicit** run (requires `EROS_ALLOW_CLAUDE_CODE_QC=1`, reviewer name, live context).
- Review UI still uses `reviewPacket()`; host line reflects Claude readiness via `reviewerHostStatus()`.

---

## Pipeline CLI

`src/cli/main.ts` `depsFor()` wires `createClaudeOpusWorkflowReviewer()` when mode authorized.

Scripts:

- `scripts/claude-opus-qc-pilot.ts` — 3-image live pilot
- `scripts/v2multi-qc-reviewer-pilot.ts` — prior defer pilot (append-only)

---

## Tests (303 pass — **TEST**, not LIVE)

- `tests/unit/claude-code-auth.test.ts` — auth / child env (**mock**, not live Claude)
- `tests/unit/claude-opus-model.test.ts` — Opus ID enforcement
- `tests/unit/mcp-qc-tools.test.ts` — base64 images, `mergeAnswers`, `recordQcMiss` jsonl
- Existing defer / independent QC tests unchanged for default mode

**Live Claude Opus review:** **BLOCKED** on this host (no `claude` CLI, no API key).

---

## Preserved

Historical `qc.json`, G1, approvals, `provider_calls.json`, Gemini ledger, prior pilot batches.