# EROS Claude Opus vision smoke test

**Date:** 2026-12-17  
**Batch:** `tll_smoke_reqc_2026-12-17T11-14-55-948Z_46cb7c80`

## Selected asset

| Field | Value |
| --- | --- |
| Selected character | **Kavya Raman** (`CHAR_KAVYA`) |
| Asset ID | `ast_d305f93e-4899-4778-bc07-140cd6f2294b` |
| Generation stage | `expression_set` / **surprised** |
| Requested expression | `surprised` |
| Target SHA-256 | `8ca6283fa6f8cf616bfba9b09ef4a046668360c873b78d3f3a36d7b34bb5ac39` |
| Approved reference IDs | `ast_e285c481…` (front), `ast_c56c142d…` (three_quarter), `ast_aab7ba7a…` (back), `ast_a1a06b05…` (profile) |
| Packet ID | `5d2595999c2b063a7cf0dbd385e8b3ee59515ecd9ee853ccc44b3bde73256f3a` |
| Pictures in packet | 7 (4 refs + target + 2 face crops) |

## Runtime

- `EROS_CLAUDE_AUTH=login`, `EROS_ALLOW_CLAUDE_CODE_QC=1`, `EROS_SEMANTIC_REVIEWER=claude_code_opus`, `EROS_CLAUDE_QC_MODEL=claude-opus-5-5`
- Resolved model: **`claude-opus-5-5`** (login auth)
- MCP: 7× `get_qc_picture` + `get_qc_packet`; picture probe returns `type: "image"` content blocks

## Visual interpretation (from persisted answers)

Reviewer compared **picture_index 4** (target) and face crops to all four reference sheets:

- **Identity:** oval face, dark-brown almond eyes, thick brows, warm-brown skin, long wavy black hair with centre part, slim build — matched **Kavya Raman**.
- **Expression:** wider eyes with visible sclera, lifted brows, slightly parted lips — reads **surprised** vs neutral front reference.

Not metadata-only; no delivery-failure wording.

## v2_simple checklist

| Item | Answer | Confidence |
| --- | --- | --- |
| `character_identity` | pass | 0.9 |
| `requested_expression_present` | pass | 0.8 |

Checklist version on packet: **`v2_simple`** (two semantic items only).

## Verdict and submission

| Field | Value |
| --- | --- |
| Semantic verdict | **pass** |
| Workflow state | **clear** |
| Submission ID | **`qcsub_1797506136558_ast_d305`** (append-only; prior `qcsub_1797505136801_ast_d305` unchanged) |

## Budget

| Metric | Value |
| --- | --- |
| Cap (this task) | USD **8.00** |
| Reserve per review | USD **2.10** |
| Reserved before smoke | success |
| Actual cost (smoke session) | USD **0.2305** |
| Reconciled | yes (`providerReportedCostUsd` from Claude Code stream) |

## Acceptance gate

| Condition | Result |
| --- | --- |
| Opus 5.5 runtime | **PASS** |
| Target + refs as image content | **PASS** |
| Grounded visual description | **PASS** |
| v2_simple two-item checklist | **PASS** |
| Evidence per item | **PASS** |
| Append-only submission | **PASS** |
| Budget reservation | **PASS** |

**Smoke acceptance: PASS**