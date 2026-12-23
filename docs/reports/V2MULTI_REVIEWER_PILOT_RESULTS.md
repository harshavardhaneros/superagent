# v2multi qc-reviewer pilot results (3 images)

**Batch ID:** `vqcp_2026-12-17T07-02-01-196Z_4d90a67e`  
**Source independent batch:** `iqc_2026-12-17T06-46-40-003Z_046145bd`  
**Reviewer configuration:** `v2multi_qc_reviewer_pilot:fable:2026-12-17`  
**Default EROS mode:** unchanged (`defer_to_agent`)  
**Historical `qc.json`:** unchanged (`qcJsonUnchanged: true` for all three)

---

## Pilot selection

| Role | Asset ID | Checklist | Images in packet |
|------|----------|-----------|------------------|
| Character design | `ast_0c19519e-2b15-4ce3-856c-702e3e5f3847` | `character_design_v1` | 1 target |
| Reference view (profile) | `ast_1f319809-cd33-4cbf-bdf0-306d2e1aa4b6` | `reference_view_v1` | 1 ref + target |
| Expression (`sad`) | `ast_240b11ee-f2ad-40b7-841f-20f6bbf351c6` | `v2_simple` | 4 refs + target |

---

## Execution mode

| Field | Value |
|-------|--------|
| `executionMode` | `answers_file` |
| Anthropic API | **Not available** (no API key / no Claude CLI on host) |
| Inference requests | **0** billable LLM calls |
| Mechanism | `getQcPacketForAsset` + multimodal packet review + `recordIndependentQcVerdict(..., { persistAssetQc: false })` |
| Resolved model | **Not measured** — alias `fable` / `claude-fable-5-2` unresolved without Claude Code init |

**Important:** This pilot proves **validation, packet attachment, and verdict semantics** on three fixtures. It does **not** prove v2multi **session cost**; re-run with Claude Code or `ANTHROPIC_API_KEY` for billing data.

---

## Per-asset results

### 1. `ast_0c19519e-2b15-4ce3-856c-702e3e5f3847` (character design)

| Metric | Value |
|--------|--------|
| Submission | `qcsub_1797490923084_ast_0c19` |
| **Validated verdict** | **fail** |
| **Workflow state** | **needs_person** |
| Semantic driver | `identifying_marks_own_side` → `not_visible`, confidence **0.55** (&lt; 0.6 on required item) |
| Other semantic items | identity, age, face/hair, style → pass |
| Usage / cost | **null** |
| Retries | 0 |

### 2. `ast_1f319809-cd33-4cbf-bdf0-306d2e1aa4b6` (reference profile)

| Metric | Value |
|--------|--------|
| Submission | `qcsub_1797490924987_ast_1f31` |
| **Validated verdict** | **fail** |
| **Workflow state** | **needs_person** |
| Semantic answered | `requested_view_match` → **pass** (0.95) |
| Server constraint | Checklist still has **`character_identity`** and **`appearance_proportions`** as **`mustPass: true`, `checkable: false`** → mandatory gap → cannot reach `pass` without checklist/schema change |
| Usage / cost | **null** |
| Retries | 0 |

### 3. `ast_240b11ee-f2ad-40b7-841f-20f6bbf351c6` (expression `sad`)

| Metric | Value |
|--------|--------|
| Submission | `qcsub_1797490926878_ast_240b` |
| **Validated verdict** | **fail** |
| **Workflow state** | **clear** |
| Semantic driver | `requested_expression_present` → **fail** (neutral face vs assigned sad) |
| Usage / cost | **null** |
| Retries | 0 |

---

## Evidence quality

- Answers use **8+ character evidence** with screen geometry where relevant (profile view).
- **No generation prompt** was supplied to the reviewer path (`assessStoredImage` still reads prompt from disk for leakage checks only).
- Independent batch **metadata** (`sha256`, `packetId`, checklist versions) matched at submission time.

---

## Artifacts

```
outputs/THE_LAST_LETTER/v2multi-qc-reviewer-pilot/vqcp_2026-12-17T07-02-01-196Z_4d90a67e/
  batch-summary.json
  ast_0c19519e-2b15-4ce3-856c-702e3e5f3847.json
  ast_1f319809-cd33-4cbf-bdf0-306d2e1aa4b6.json
  ast_240b11ee-f2ad-40b7-841f-20f6bbf351c6.json
outputs/THE_LAST_LETTER/qc-verdict-submissions/qcsub_1797490923084_ast_0c19.json
… (two additional qcsub files)
```

---

## Re-run command

```bash
# Dry run
node --experimental-strip-types scripts/v2multi-qc-reviewer-pilot.ts --dry-run

# Execute (no qc.json overwrite)
node --experimental-strip-types scripts/v2multi-qc-reviewer-pilot.ts --execute

# With Anthropic when available
ANTHROPIC_API_KEY=… V2MULTI_QC_RESOLVED_MODEL=claude-fable-5-2 \
  node --experimental-strip-types scripts/v2multi-qc-reviewer-pilot.ts --execute
```