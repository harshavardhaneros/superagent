# v2multi qc-reviewer vs Gemini 3.1 Pro Preview — semantic QC cost and quality

**Project:** THE_LAST_LETTER  
**Pilot batch:** `vqcp_2026-12-17T07-02-01-196Z_4d90a67e`  
**Gemini source:** `outputs/THE_LAST_LETTER/provider_calls.json` (`workflowStep: vision_qc`, `modelId: gemini-3.1-pro-preview`)  
**Date:** 2026-12-17

---

## 1. Model resolution (v2multi)

| Item | Value |
|------|--------|
| Agent alias | `fable` (`qc-reviewer.md` frontmatter) |
| Resolved model (reference E2E init) | **`claude-fable-5-2`** |
| Provider | **Anthropic** (Claude Code) |
| Pilot measured model | **Not executed** — no Claude Code / API on audit host |
| LLM requests per image (design) | 1 session; **N turns** inside session (`num_turns` on `result`) |
| Pilot LLM requests | **0** |

See `V2MULTI_REVIEWER_RUNTIME_AND_COST_AUDIT.md` for mechanism detail.

---

## 2. Cost comparison (semantic vision QC only)

Costs are **usage_calculated** on Gemini rows unless noted. v2multi column is **not available** for this pilot.

| Metric | Gemini 3.1 Pro Preview (historical) | v2multi qc-reviewer (pilot) |
|--------|-------------------------------------|-----------------------------|
| **Provider** | `gemini-vision` | Anthropic (intended) |
| **Exact model** | `gemini-3.1-pro-preview` | `claude-fable-5-2` (init; not verified here) |
| **Provider call ID** | see per-row | — |

### `ast_0c19519e-2b15-4ce3-856c-702e3e5f3847` (character design)

| Metric | Gemini | v2multi pilot |
|--------|--------|---------------|
| Input text tokens | 4512 | — |
| Output text tokens | 589 | — |
| Image usage | 3360 (ledger **estimated**) / 3224 IMAGE in `raw` | — |
| Total tokens (ledger) | 5101 | — |
| Model requests | 1 | 0 |
| Retries | 0 | 0 |
| **Cost / image** | **$0.016092** `finalCostUsd` | **not measured** |
| Runtime | 11.6 s | validation-only (~2 s wall) |
| **Verdict** | pass (`qc.json` historical) | **fail** / needs_person |

### `ast_1f319809-cd33-4cbf-bdf0-306d2e1aa4b6` (reference profile)

| Metric | Gemini | v2multi pilot |
|--------|--------|---------------|
| Provider call | `c5f95cc0-dcef-40c8-9561-240958ea58e9` | — |
| Input text tokens | 5618 | — |
| Output text tokens | 579 | — |
| Image usage | 4480 est. / 4252 IMAGE in `raw` | — |
| Total tokens | 6197 | — |
| **Cost / image** | **$0.018184** | **not measured** |
| Runtime | 11.4 s | validation-only |
| **Verdict** | pass (historical) | **fail** / needs_person |

### `ast_1f319809-…` checklist note

Gemini QC used a **richer checklist** in historical `qc.json` (`identity_matches_reference`, `mark_side`, …). Current `reference_view_v1` defers most identity rows as **non-checkable** but **mustPass**, so the server **cannot** emit `pass` even when `requested_view_match` passes. This is an **EROS checklist/schema** difference, not proof that Gemini “sees” more.

### `ast_240b11ee-f2ad-40b7-841f-20f6bbf351c6` (expression `sad`)

| Metric | Gemini | v2multi pilot |
|--------|--------|---------------|
| Provider call | `2ab7fada-9f2c-4f39-83d2-abeacd6f6585` | — |
| Input text tokens | 8933 | — |
| Output text tokens | 833 | — |
| Image usage | 7840 est. / 7428 IMAGE in `raw` | — |
| Total tokens | 9766 | — |
| **Cost / image** | **$0.027862** | **not measured** |
| Runtime | 16.3 s | validation-only |
| **Verdict** | **fail** (historical: `framing`) | **fail** (`requested_expression_present`) |

**Three-image Gemini vision QC total (historical):** ~**$0.062138** (sum of `finalCostUsd` above).  
**Three-image v2multi pilot total:** **unknown** (no billed sessions).

### Token accounting differences

- Gemini ledger stores **`inputImageTokens`** (often **estimated**) plus modality splits in `usage.raw.promptTokensDetails`.
- Anthropic / Claude Code session cost is **`total_cost_usd`**-first; per-modality image tokens are **not** mirrored in EROS for v2multi.
- **Do not** claim v2multi is cheaper from text-token counts alone.

### Illustrative v2multi session costs (not TLL measurements)

E2E unit fixtures cite **`total_cost_usd`** of **$0.12–$0.42** per **whole child session** (may include multiple turns). Use only as **order-of-magnitude estimate** until three live QC sessions are captured.

**Projected 25-asset cost (estimate only):**

| Assumption | Range |
|------------|--------|
| Low ($0.12 × 25) | **$3.00** |
| High ($0.42 × 25) | **$10.50** |
| Gemini actual 25× (if ~$0.02/image avg. from sample) | **~$1.50–$2.00** scale — **not** recomputed for all 25 rows here |

Label: **estimate**, not invoice-confirmed for either provider.

---

## 3. Quality and agreement (3 assets — not statistically significant)

| Topic | Observation |
|-------|-------------|
| **Character design** | Gemini **pass** (incl. scar on own-left). Pilot **not_visible** scar → **needs_person**. Possible false negative or resolution limit; warrants human review. |
| **Reference view** | Pilot **pass** on orientation; server **fail** due to **non-checkable mandatory** identity rows — **process/schema** issue. |
| **Expression** | Both **fail**, but **different items**: Gemini **`framing`** (legacy checklist); pilot **`requested_expression_present`** under **`v2_simple`**. |
| **False positives** | Not assessed (N=3). |
| **Evidence** | Pilot answers cite visible geometry; Gemini historical answers are shorter in `qc.json`. |
| **Escalation** | Pilot explicitly yields **needs_person** where confidence &lt; 0.6 or marks not visible. |

---

## 4. Is v2multi genuinely cheaper?

**Cannot conclude from this pilot.**

- Gemini costs for the three assets are **known** (~$0.02/image class for these packets).
- v2multi **billed cost was not captured**.
- Claude Code session pricing and image token policies differ from Gemini vision QC.

---

## 5. Recommendation (production semantic reviewer)

1. **Keep default `defer_to_agent`** until a **paid Claude Code pilot** records `init.model` + `total_cost_usd` on the same three assets.
2. **Fix `reference_view_v1` mandatory non-checkable identity items** (either make them checkable for the qc-reviewer or stop requiring them for `pass`) before comparing pass rates to Gemini.
3. **If cost parity or lower** is confirmed on Anthropic sessions **and** quality is acceptable on a larger sample, adopt **v2multi-style Claude qc-reviewer** for semantic deferral; otherwise retain **Gemini `paid_agent`** for automated semantic QC where API billing is already integrated (`provider_calls.json`).
4. **Do not switch** on three examples or on text-token comparisons alone.

---

## 6. Reviewed asset summary (requested deliverable)

| Asset ID | Pilot validated verdict | Workflow | Gemini historical verdict | Semantic QC cost (Gemini) |
|----------|-------------------------|----------|---------------------------|---------------------------|
| `ast_0c19519e-2b15-4ce3-856c-702e3e5f3847` | fail | needs_person | pass | $0.016092 |
| `ast_1f319809-cd33-4cbf-bdf0-306d2e1aa4b6` | fail | needs_person | pass | $0.018184 |
| `ast_240b11ee-f2ad-40b7-841f-20f6bbf351c6` | fail | clear | fail | $0.027862 |

**Usage records (v2multi):** none (0 API calls).  
**Comparison report path:** this file.  
**Runtime audit:** `docs/reports/V2MULTI_REVIEWER_RUNTIME_AND_COST_AUDIT.md`.  
**Pilot detail:** `docs/reports/V2MULTI_REVIEWER_PILOT_RESULTS.md`.