# Targeted THE LAST LETTER — Arjun Dev & Kavya Raman Claude Opus re-QC

**Date:** 2026-12-17  
**Batch:** `tll_ak_2026-12-17T10-58-13-965Z_0274da0f`  
**74-image batch:** **NOT executed**

---

## Asset selection (**SOURCE** + **RUNTIME**)

Criteria: latest `createdAt` among `lineage: current` image assets per `entityCode`, validated against metadata, registry, and expression pipeline stage.

| Character | Asset ID | Stage | Created at | SHA-256 (prefix) | Selection reason |
|-----------|----------|-------|------------|------------------|------------------|
| **Kavya Raman** (`CHAR_KAVYA`) | `ast_d305f93e-4899-4778-bc07-140cd6f2294b` | `expression_set` / **surprised** | 2026-12-16T07:30:16.383Z | `8ca6283fa6f8…` | Chronologically latest generated image for Kavya; matches `expression-manifest.json` final expression slot; Nano Banana 3; 4 approved reference sheets attached. |
| **Arjun Dev** (`CHAR_ARJUN`) | `ast_661fe2ff-ef24-4483-9c14-6c78bb9073df` | `expression_set` / **surprised** | 2026-12-16T07:29:59.211Z | `8f74905a45df…` | Chronologically latest generated image for Arjun; same pipeline stage; 4 reference sheets attached. |

Not selected: older design/reference assets (superseded by expression stage).

---

## Batch prep (**DRY_RUN**)

- Manifest: `outputs/THE_LAST_LETTER/claude-opus-reqc/tll_ak_2026-12-17T10-58-13-965Z_0274da0f/batch-manifest.json`
- 2 evaluations, 7 pictures each (4 refs @ 512 px JPEG, target @ 768 px, 2 face crops @ 512 px)
- `persistAssetQc: false` — historical `assets/*/qc.json` unchanged (**verified**)

---

## Budget (**LIVE**)

| Item | Value |
|------|------:|
| Hard cap set | **USD 3.00** (`EROS_CLAUDE_QC_BUDGET_USD`) |
| Actual spend | **USD 3.4233** (Claude Code `total_cost_usd`) |
| Enforcement gap | Pre-asset gate only; second asset started when `spent < cap` after first (~USD 1.92). **Blocker** — see `EROS_IMAGE_PIPELINE_ACCEPTANCE_GAPS.md`. |

Estimate before run: ~USD 1.5–2.0 per asset from prior pilots; cap USD 3 intended for **one** asset or tight two; both ran.

---

## Live execution (**LIVE**)

| Character | Asset | Session `ok` | `record_qc_verdict:ok` | Model | Cost USD |
|-----------|-------|:------------:|:----------------------:|-------|---------:|
| Kavya Raman | `ast_d305…` | yes | yes | claude-opus-5-5 | 1.9191 |
| Arjun Dev | `ast_661f…` | yes | yes | claude-opus-5-5 | 1.5042 |

Auth: login, no API key. MCP: `get_qc_packet`, 7× `get_qc_picture`, `record_qc_verdict`.

---

## Persisted verdicts (**LIVE**)

| Character | Submission ID | Overall | Workflow | Primary semantic |
|-----------|---------------|---------|----------|------------------|
| Kavya | `qcsub_1797505136801_ast_d305` | **fail** | **needs_person** | `requested_expression_present` → **not_visible** |
| Arjun | `qcsub_1797505171558_ast_661f` | **fail** | **needs_person** | `requested_expression_present` → **not_visible** |

### Evidence (summaries)

- **Kavya:** Face region “not rendered for viewing”; cannot judge surprised expression; asks human review.
- **Arjun:** Target picture “persisted to a file and not rendered”; face crops described as “raw base64 text, not viewable”.

**Note:** Packet checklist marked `character_identity` as **not checkable** (`unavailableReason`: no approved identity reference role on checklist row) despite four reference images in packet — **schema gap** (`EROS_IMAGE_PIPELINE_ACCEPTANCE_GAPS.md`).

Historical `qc.json` verdicts remain **fail** (unchanged).

---

## Commands

```bash
# Dry-run
node --experimental-strip-types scripts/tll-arjun-kavya-reqc.ts

# Live (authorized)
export EROS_CLAUDE_QC_BUDGET_AUTHORIZED=1 EROS_CLAUDE_QC_BUDGET_USD=3
export EROS_CLAUDE_AUTH=login EROS_ALLOW_CLAUDE_CODE_QC=1
export EROS_SEMANTIC_REVIEWER=claude_code_opus EROS_CLAUDE_QC_MODEL=claude-opus-5-5
node --experimental-strip-types scripts/tll-arjun-kavya-reqc.ts --execute
```