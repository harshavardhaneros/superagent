# THE LAST LETTER — fresh example end-to-end validation (plan)

**Date:** 2026-12-17  
**Status:** **Planning and no-cost verification only** — no paid Nano Banana generation authorized.

---

## Proposed example

| Field | Value |
|-------|--------|
| Project | `THE_LAST_LETTER` |
| Characters | Kavya Raman + Arjun Dev (existing world bible) |
| Starting point | New design-option generation **or** reuse approved design `ast_0c19519e…` (Kavya) / `ast_f2a4b3fc…` (Arjun) per `character_portraits_registry.json` |

**Recommended fresh path:** one **new expression** slot (e.g. re-run **neutral**) after fixing Claude image visibility — avoids full redesign cost.

---

## Applicable stages (**SOURCE** `workflows/advance.ts`, `gates.ts`)

1. Design options (`character_design`) — if new concept  
2. Design approval (studio / CLI)  
3. Reference sheets (4 views)  
4. Expression set (5 expressions, `v2_simple` QC)  
5. Costumes / props / locations — as shot list requires (TLL shots SCENE_01–04)  
6. Scene keys / storyboard / keyframes — when enabled in fixture  
7. G1 Look & Voice Lock — **human only** (`lookDevApprovalGate: g1_only`)

---

## QC automation (**SOURCE** + **TEST**)

| Step | Mechanism |
|------|-----------|
| Post-generate technical QC | `assessStoredImage` deterministic |
| Semantic QC | `EROS_SEMANTIC_REVIEWER=claude_code_opus` + `createClaudeOpusWorkflowReviewer` |
| Pass → advance | `advancePipeline` when eligibility + workflow rules satisfied |
| Fail / needs_person | Blocks `advancePipeline` dependent stages |
| G1 | `recordStudioG1IfReady` — human approval only |

**No-cost tests:** `tests/unit/workflow-qc-gates.test.ts`

---

## Dry-run checklist (before any live generation)

- [ ] `resolveSemanticReviewerMode` → `claude_code_opus` with live + confirm-paid + env flags  
- [ ] Claude MCP images visible to reviewer (fix content/blocker from targeted re-QC)  
- [ ] `character_identity` checkable with approved refs on expression QC (**gap**)  
- [ ] Generation ledger policy (`ledgerPolicy` for TLL dev caps)  
- [ ] Separate user authorization for Nano Banana spend  

---

## Execution status

| Stage | Status |
|-------|--------|
| Targeted Opus re-QC (2 images) | **LIVE** completed |
| Fresh generation | **Not run** — authorization required |
| Full pipeline to final stage | **Not run** |

---

## G1

`outputs/THE_LAST_LETTER/g1.json` present (reference-library lock). **Not** auto-approved by QC. Human G1 unchanged.