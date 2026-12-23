# EROS — Full workflow acceptance matrix

| # | Criterion | Status | Blocker / note |
| --- | --- | --- | --- |
| 1 | All look-dev stages implemented in code | **Pass** | Stages 4–10 require `continuePastExpressions` to auto-chain |
| 2 | Stages executable with mock provider | **Pass** | `tll-full-mocked-e2e.test.ts` + helpers |
| 3 | Stage outputs feed next stage refs | **Pass** | parentAssetId / referenceAssetIds traced |
| 4 | Visual continuity via approved refs | **Pass** | `approved()` filter in checklist builder |
| 5 | Task-specific QC versions (design/ref/expr) | **Pass** | v2_simple family active |
| 6 | QC enforced before downstream | **Pass** | gates + `ready()` + Studio 409 |
| 7 | Auto-advance after QC pass | **Partial** | QC unlocks eligibility; Studio approve + stage actions required — see `EROS_AUTOMATIC_WORKFLOW_TRANSITION_GAPS.md` |
| 8 | Failures block dependents | **Pass** | Verified |
| 9 | Lineage / stale rules | **Pass** | Verified |
| 10 | No-cost demonstration | **Pass** | 343 tests + validate-bible |
| 11 | Storyboard/keyframe dedicated QC versions | **Fail** | `generic_stills_v1` only |
| 12 | FRAME_PATCH distinct QC | **Fail** | Shares generic shot checklist |
| 13 | Asset Manager handoff | **Fail** | Local `outputs/` only |
| 14 | Production API / Postgres ledger | **Fail** | Local JSON ledger (by design in prototype) |
| 15 | Opus QC on every workflow save | **Partial** | Default defer/local/mock unless configured |
| 16 | Full TLL mocked E2E (design → handoff) | **Pass** | `EROS_COMPLETE_TLL_MOCKED_E2E_VERIFICATION.md` |
| 17 | FRAME_PATCH integration (mocked) | **Pass** | `EROS_FRAME_PATCH_INTEGRATION_VERIFICATION.md` |
| 18 | Later-stage checklist review vs v2_simple | **Pass** | Recommendations only — `EROS_LATER_STAGE_V2_SIMPLE_CHECKLIST_REVIEW.md` |

## Remaining blockers (production-ready)

1. External **Asset Manager** upload + asset reference contract.
2. **Production API** deployment with MCP tools (`lookdev.ts` / `production.ts` parity).
3. **Dedicated QC registry** entries for storyboard / keyframe / frame_patch.
4. **`packages/contracts`** extraction (D1 — not started per audit scope).
5. Integration tests — **350/350** with TLL E2E + FRAME_PATCH + checklist alignment tests.
6. `location_v1` first-pass mandatory gap — document; propose `location_v2_simple` before registry change.

## Recommendation before D1

Proceed with **shared contracts extraction**; keep workflow behavior stable. Use mocked E2E suite as regression guard when touching `advance.ts`, `deliverables.ts`, or QC registry.