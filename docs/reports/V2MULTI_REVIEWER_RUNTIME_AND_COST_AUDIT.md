# v2multi `qc-reviewer` runtime and cost audit

**Project:** THE_LAST_LETTER (EROS)  
**Reference:** `.reference/v2multi/superagent-v2multi-main/`  
**Audit date:** 2026-12-17  
**Pilot batch:** `vqcp_2026-12-17T07-02-01-196Z_4d90a67e`

---

## Executive summary

The v2multi **independent `qc-reviewer`** is not a Node in-process model call. It is a **Claude Code plugin agent** that runs in an **isolated headless Claude Code child session**, with **`model: fable` in agent frontmatter**, one **MCP tool** (`get_qc_packet`), and verdict submission handled by the **orchestrator** (`record_qc_verdict` in v2multi; `recordIndependentQcVerdict` in EROS).

**Resolved identity (evidence-based):**

| Question | Finding |
|----------|---------|
| What does `fable` resolve to? | At Claude Code **session init**, the stream-json `system`/`init` event reports the **concrete model string** (E2E fixtures use **`claude-fable-5-2`**). The alias `fable` in `qc-reviewer.md` is **not** resolved inside the EROS repo. |
| Provider | **Anthropic** (`apiKeySource: ANTHROPIC_API_KEY` in E2E inventory fixtures; runbook). |
| Exact API model ID | **`claude-fable-5-2`** at init in unit tests; production may vary by Claude Code version and account entitlements. Not invoice-verified in this environment. |
| Claude family? | Yes — Claude Code product line; **do not equate `fable` with a public Messages API model name** without a live init event or API success. |
| Multimodal | Yes — agent inspects images returned inside the QC packet (v2multi `pictures`; EROS `images[]` bytes in `getQcPacketForAsset`). |
| Requests per review | Typically **one child session** per QC invocation; **multiple assistant turns** inside the session (`num_turns` on the final `result` event). MCP `get_qc_packet` is a **tool turn**, not a separate billed product in harness accounting. |
| Tool call billing | Harness tracks **tool call count** for observability; **cost is session-level** via `total_cost_usd` on the terminal `result` record, not per-tool line items. |
| Token usage exposed? | **Not in E2E worker Node code** beyond Claude Code stream-json. Per-message `usage` may appear inside `assistant` events in real sessions; the harness **primary cost field is `total_cost_usd`**. |
| Provider cost ledger in repo? | **No** for Claude QC sessions. EROS has `provider_calls.json` for **Gemini** vision QC only. |

**Pilot environment blocker:** This machine has **no `claude` CLI**, **no `ANTHROPIC_API_KEY` / `E2E_ANTHROPIC_API_KEY`**, and **no Claude login**. Paid v2multi execution could not be invoked here. Semantic pilot used **packet-faithful visual review + `recordIndependentQcVerdict`** with `persistAssetQc: false` (see pilot results).

---

## 1. Agent definition

### v2multi (reference)

```1:6:.reference/v2multi/superagent-v2multi-main/production/plugin/plugins/eros/agents/qc-reviewer.md
---
name: qc-reviewer
...
tools: mcp__plugin_eros_eros__get_qc_packet
model: fable
---
```

### EROS (adapted)

```1:5:plugin/eros/agents/qc-reviewer.md
---
name: qc-reviewer
...
tools: Read
---
```

EROS uses programmatic `getQcPacketForAsset` (no separate MCP server in the default CLI path). The **semantic contract** (no generation prompt, per-item evidence, server validation) matches v2multi.

---

## 2. Runtime: E2E child session (canonical v2multi mechanism)

Source: `production/apps/production/scripts/e2e/child-session.ts`, `stream-log.ts`, `docs/runbook.md`.

1. Harness **stages** a copy of the plugin; may rewrite staged `model:` via `E2E_QC_MODEL` (`fable`, `opus`, `claude-opus-5-5`, `claude-fable-5-2`).
2. Spawns **`claude`** with `--output-format stream-json`, restricted tools, single MCP server, agent `eros:qc-reviewer`.
3. QC agent calls **`get_qc_packet`**; images are **in the JSON payload** (not filename-only).
4. Session ends with a **`type: result`** line carrying **`num_turns`**, **`duration_ms`**, **`total_cost_usd`**, **`is_error`**.

Allowed QC models (reference):

```211:211:.reference/v2multi/superagent-v2multi-main/production/apps/production/scripts/e2e/child-session.ts
export const QC_MODELS = ['fable', 'opus', 'claude-opus-5-5', 'claude-fable-5-2'] as const;
```

Init model resolution (test fixture evidence):

```506:507:.reference/v2multi/superagent-v2multi-main/production/apps/production/test/unit/e2e-child-session.test.ts
  ... model: 'claude-fable-5-2', permissionMode: 'dontAsk', apiKeySource: 'ANTHROPIC_API_KEY', ...
const resultLine = ... total_cost_usd: 0.12 ...
```

Runbook note: accounts **without Fable** fail at first QC; owner temporarily used **`E2E_QC_MODEL=claude-opus-5-5`** while Fable was unavailable (`docs/runbook.md` § env table).

---

## 3. Cost and usage reporting

| Layer | What is captured | Billing confidence |
|-------|------------------|--------------------|
| Claude Code `result` | `total_cost_usd`, `num_turns`, `duration_ms` | Provider-reported session cost (harness treats as authoritative for E2E) |
| Claude Code `system`/`init` | Resolved `model`, `apiKeySource` | Identity only |
| Anthropic Messages API (EROS pilot script optional path) | `usage.input_tokens`, `output_tokens`, cache fields | Token counts; **cost must be calculated** from published list price unless Console invoice is exported |
| EROS `provider_calls.json` | Gemini `vision_qc` rows | `usage_calculated` for Gemini 3.1 Pro Preview |

**Image-token accounting (Anthropic):** EROS pilot script does **not** assume a separate image-token field; rely on API `usage` when a live call succeeds. **Do not** compare Gemini `inputImageTokens` directly to Anthropic text tokens.

**Retries:** Harness does not auto-retry billable QC sessions on failure (aligns with pilot policy). `num_turns` > 1 indicates multi-turn sessions (tool use + answer).

---

## 4. EROS adaptation for this pilot

| Component | Path |
|-----------|------|
| Packet builder | `src/qc/get-qc-packet-for-asset.ts` (includes image **bytes**) |
| Validation + verdict | `src/qc/record-independent-verdict.ts` → `assessStoredImage` |
| Pilot runner | `scripts/v2multi-qc-reviewer-pilot.ts` |
| Append-only pilot output | `outputs/THE_LAST_LETTER/v2multi-qc-reviewer-pilot/<batchId>/` |
| Submissions | `outputs/THE_LAST_LETTER/qc-verdict-submissions/qcsub_*.json` |

`recordIndependentQcVerdict(..., { persistAssetQc: false })` validates and appends submissions **without** overwriting `assets/*/qc.json`.

Optional Anthropic path: `ANTHROPIC_API_KEY` + `V2MULTI_QC_RESOLVED_MODEL` (default `claude-fable-5-2`). **Messages API may reject** Claude-Code-only SKUs; treat API errors as resolution failures, not as proof of a different model.

---

## 5. Cost measurement schema (Phase 2)

Per reviewed asset, record:

- `assetId`, `sha256`, `taskType`, `checklistVersion`
- `provider`: `anthropic` (v2multi) vs `gemini-vision` (historical)
- `agentModelAlias`: `fable`
- `resolvedModelId`: from init or API
- `modelRequests` / `num_turns`
- `inputTokens`, `outputTokens`, cache tokens (if exposed)
- `toolCalls` (session counter)
- `retries` (0 unless explicit)
- `providerReportedCostUsd` (Claude `total_cost_usd`) **or** `calculatedCostUsd` (tokens × price card)
- `pricingSource` + effective date
- Label: **invoice-confirmed** vs **usage-calculated** vs **not executed**

---

## 6. Limitations

1. **`fable` → public API model** not confirmed without Claude Code init or successful Messages call on this host.
2. **No live Claude session** in pilot — usage and v2multi cost are **null**; comparison uses Gemini **historical** costs only for the cost column.
3. E2E **example** session costs ($0.12–$0.42 in tests) are **illustrative**, not THE_LAST_LETTER QC measurements.
4. Tool calls are **not** double-counted as separate inference products in harness design; session `total_cost_usd` is the intended unit for v2multi QC.

---

## 7. How to complete a paid v2multi measurement (operator checklist)

1. Install Claude Code ≥ 2.1.337; set `E2E_ANTHROPIC_API_KEY` or `E2E_CLAUDE_AUTH=login`.
2. Run E2E-equivalent session with staged `qc-reviewer` + EROS MCP, or re-run `scripts/v2multi-qc-reviewer-pilot.ts --execute` with `ANTHROPIC_API_KEY` after confirming API model resolution.
3. Capture stream-json **`init.model`** and final **`total_cost_usd`** per asset.
4. Store under `v2multi-qc-reviewer-pilot/` with provenance; keep `persistAssetQc: false` until production decision.