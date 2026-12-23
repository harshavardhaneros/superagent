# EROS — Automatic workflow transition audit

**Target behavior (product):** QC pass unlocks the next eligible stage; failed QC blocks downstream; unresolved QC cannot silently pass; **G1 remains human**; no duplicate paid jobs.

## Transition matrix

| From | To | Automatic today? | Mechanism | Gap |
| --- | --- | --- | --- | --- |
| Design QC pass (`g1_only`) | Reference sheet eligible | **Partial** | `selectedDesign` + `advancePipeline` / Studio `onApproved` | No background job; needs `advancePipeline` or Studio callback |
| Reference views saved | Expressions eligible | **No** | `advancePipeline` returns `expressions_eligible` until `autoStartExpressions` or `/api/stage-action` | Explicit stage action for TLL |
| Reference gates (all chars) | `runExpressions` | **Only if** `autoStartExpressions: true` | `advance.ts` | Not default in Studio-only flow |
| Expressions QC complete | Costume | **Only if** `continuePastExpressions: true` | `advance.ts` | Normal Studio flow stops after expressions |
| Costume QC + **studio approve** | Props | **Partial** | `runPropReferences` after `costumeReady` + `ready()` | QC pass alone insufficient — **approval required** |
| Props approved | Locations | Same | `propsReady` + `ready()` | Blocked status until approve |
| Locations approved | Scene keys | Same | location gate in `runSceneKeys` | |
| Scene keys approved | Storyboard | Same | `shotSources` + `ready()` | |
| Storyboard approved | Keyframes | Same | `runKeyframeFrames` checks `ready(board)` | |
| Keyframe / patch | Next stage | N/A | Manual / future coordinator | No auto-chain after keyframes |
| Look-dev + production package QC | G1 (`g1_only`) | **No** | `recordLookDevG1IfReady(reviewer)` | Requires human reviewer string + **full package** QC pass |
| Per-asset QC pass | Downstream eligibility | **No** | `ready()` needs **studio** `approval.state === "approved"` | QC pass ≠ approval (by design) |
| QC fail | Downstream | **Yes** | `ready()`, `costumeReady`, `propsReady`, shot notes | Verified in tests |
| Stale upstream | Dependents | **Yes** | `invalidateDependentsOf`, `findGenerated` source check | Verified |
| Lost provider response | Retry | **Yes (blocked)** | `responseLost` — no silent retry | Verified |

## What is *not* a human gate before G1

- Per-design Studio approval on TLL (`lookDevApprovalGate: g1_only`) — QC pass selects design.
- Reference **QC** gates (but TLL still needs **Studio** on each reference view for `referenceViewCountsForG1`).

## What *is* still human before / at G1

1. Studio approval on every reference view (TLL).
2. Studio approval on costumes → storyboard chain (and most production stills).
3. **G1** — `recordLookDevG1IfReady` / Studio G1 tools; not written by `advancePipeline`.
4. Expression start on TLL — `/api/stage-action` unless caller passes `autoStartExpressions`.

## Safety preserved

- Budget / repair / `responseLost` unchanged.
- Studio 409 on bad QC / `not_visible` (pre-generation tests).
- No auto-approval inside `advancePipeline`.

## Recommendations (no code change in this audit)

1. Document in Studio UI that **QC pass advances eligibility, not execution** — execution needs stage action or `continuePastExpressions` in tooling.
2. When adding auto-orchestration, hook **after** studio approve + `ready()`, not raw QC pass.
3. Split G1 package scope for TLL: look-dev-only vs full-bible lock (today: full package in `summarizeLookDevPackage`).

## Test coverage

- `tests/integration/tll-full-mocked-e2e.test.ts` — gates, lineage, handoff packet.
- `tests/integration/workflow-gates.test.ts`, `last-letter-pre-generation-verification.test.ts` — look-dev gates.