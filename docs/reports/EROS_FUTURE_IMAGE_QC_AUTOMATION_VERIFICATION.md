# Future image QC automation verification

**Date:** 2026-12-17  
**Label:** **SOURCE** unless noted

---

## Intended lifecycle

```text
Generate (Nano Banana 3) → persist asset → technical QA → QC packet
  → Claude Opus qc-reviewer → validate → append verdict → stage gate / repair
```

G1 remains human approval; no extra human gate before G1 beyond QC policy (**SOURCE** `workflows/run.ts`, fixtures).

---

## Routing when env is set

| Variable | Effect |
|----------|--------|
| `EROS_SEMANTIC_REVIEWER=claude_code_opus` | `resolveSemanticReviewerMode` → `claude_code_opus` when live + authorized |
| `EROS_ALLOW_CLAUDE_CODE_QC=1` | Required for Opus path |
| `EROS_CLAUDE_AUTH=login` | Child session uses VM login (**SOURCE** `auth.ts`) |
| `EROS_CLAUDE_QC_MODEL=claude-opus-5-5` | Opus alias |

`src/cli/main.ts` `depsFor()`:

- `createClaudeOpusWorkflowReviewer` → `runOpusImageQc` on each generated image QC step
- `semanticReviewerMode: "claude_code_opus"` → `assessStoredImage` with real semantic answers

**No Gemini/Qwen** on this path when `EROS_SEMANTIC_REVIEWER=claude_code_opus` (**SOURCE** `semantic-reviewer-config.ts`).

---

## Same MCP + delivery as batch

New images use:

- `getQcPacketForAsset` / `collectQcPacketImages` (refs, 768 px target, face crops)
- Ephemeral `eros_qc` HTTP MCP in child sessions (**SOURCE** `run-opus-image-qc.ts`)
- `recordIndependentQcVerdict` append-only submissions

---

## Gating after QC (**SOURCE**)

- `productionEligibility` / workflow status in `workflows/run.ts`
- QC **fail** blocks dependent stages; repair ladder optional bounded regen
- Pass does not write human approval

---

## Verification performed this task

| Item | Method |
|------|--------|
| Code path wired | **SOURCE** read `cli/main.ts`, `claude-opus-workflow-reviewer.ts` |
| Login + Opus host ready | **RUNTIME** |
| Delivery + validation fixes | **TEST** + **DRY_RUN** batch |
| End-to-end live generate + Opus | **Not run** (no paid / no generation) |

---

## Operator note for production runs

Live `eros` CLI generation with Opus QC still needs:

- `--live --confirm-paid` (generation ledger)
- **Separate** `EROS_CLAUDE_QC_BUDGET_AUTHORIZED` + budget for Claude QC when using batch-style gating

Consider unifying budget env in a follow-up; batch re-QC uses `claude-opus-reqc-execute.ts` independently.