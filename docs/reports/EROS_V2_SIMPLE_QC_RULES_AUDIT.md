# EROS v2_simple QC rules audit

**Date:** 2026-12-17  
**Scope:** Restore `v2_simple` as baseline for Claude Opus expression QC (no paid verification).

## Sources inspected

| Source | Role |
| --- | --- |
| `src/qc/expression-checklist.ts` | Canonical `EXPRESSION_QC_CHECKLIST_VERSION = "v2_simple"`; two semantic items only |
| `tests/unit/expression-qc-simple.test.ts` | Regression for two-item checklist and repair eligibility |
| `plugin/eros/skills/qc-judgement/SKILL.md` | Documented v2_simple rules (no micro-expression fails) |
| `src/qc/checklist-v2.ts` | Routes `expression_set` → `buildExpressionImageChecklist` + technical rows |
| `src/qc/verdict-evidence.ts` | Delivery vs semantic `not_visible`; `requested_view_match` orientation gate |

## v2_simple rules (authoritative)

**Expression_set semantic checklist (mandatory):**

1. **`character_identity`** — Person matches approved character references where observable; lighting/pose/expression variation alone is not a fail; micro-detail fishing is discouraged.
2. **`requested_expression_present`** — Assigned emotion is visibly readable overall; not brow/tear/mouth micro-requirements.

Technical items (`image_readable`, `aspect_ratio`, etc.) remain server-measured and separate.

## Comparison table

| QC requirement | v2_simple behavior | Prior Claude QC behavior | Problem | Fix adopted |
| --- | --- | --- | --- | --- |
| Expression semantic item count | Exactly 2 checkable semantic rows | Same shape in code, but identity row often `checkable: false` | TLL refs stored with generic `role: "reference"`; `approved(refs, "character_identity")` empty | `expressionIdentityReferenceIds()` uses approved `character_reference_sheet` / `character_design`; `approvedReferences()` assigns `character_reference_view` on expression targets |
| Reference role meaning | Identity vs view context distinguished | All four sheets treated as one role string | Reviewer packet lacked semantic role metadata | `referenceQcRole()` in `src/qc/reference-roles.ts` |
| Identity on expression task | Reasonable facial/character consistency vs refs | Effectively skipped (`checkable: false`) | False `needs_person` / empty checklist refs | Identity refs = all approved sheets on asset; expression item uses primary front sheet only for `referenceAssetIds` |
| `requested_view_match` | Reference-sheet stages only | Could apply orientation rules to expressions | Not applicable to expression QC in v2_simple | Unchanged: expression path does not add view-match row |
| `not_visible` | Genuine unobservable detail in the image | Reviewer cited transport/base64 failures as `not_visible` | Conflated delivery failure with semantics | Extended `reviewerDeliveryFailureEvidence()` patterns; validator rejects delivery wording |
| Generation prompt in packet | Never included | `saw_generation_prompt: false` enforced | — | Unchanged |

## Unnecessary strict requirements removed or corrected

- **Not added:** costume, background, full reference-sheet orientation, or micro-expression rows on expression tasks (still absent per v2_simple).
- **Corrected:** Identity check no longer disabled when the only attached refs are approved `character_reference_sheet` assets (TLL Arjun/Kavya pattern).
- **Not weakened:** Pass still requires evidence; delivery failures cannot masquerade as `not_visible`; `requested_view_match` rules unchanged for reference-view tasks.

## Adopted checklist behavior (expression_set)

- Checklist version: `v2_simple` (`buildExpressionImageChecklist`).
- Identity: compare observable features to approved sheets/design; `referenceAssetIds` lists all qualifying sheets.
- Expression presence: judged on target image; optional primary front ref id for labeling only.
- Uncertainty: `not_visible` when the photograph genuinely cannot support the check (not when MCP failed to deliver pixels).