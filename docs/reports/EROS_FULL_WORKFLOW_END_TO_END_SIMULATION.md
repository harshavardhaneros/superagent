# EROS — End-to-end workflow simulation (no-cost)

**Label:** This is a **simulation** using mocks and fixtures — not a live image-generation campaign.

## Runs performed

| Run | Command / tests | What it exercised |
| --- | --- | --- |
| A | `npm run eros -- validate-bible --fixture fixtures/the-last-letter/project.json` | World Bible validity + design checklist sample (8 items = 6 tech + 2 semantic) |
| B | Node one-liner `buildImageChecklist` for all deliverable types | Registry versions + semantic item names (`first-light-demo`) |
| C | Expression bible path | `fixtures/the-last-letter` → 2 semantic items confirmed |
| D | `npm test` (full suite) | Mocked TLL + Meera pipelines: design → refs → G1 → expressions → costume gate; repair ladder; gates; lineage |
| E | `npm run typecheck` | Types across workflow |

## Deepest simulated path (integration)

**Fixture:** `fixtures/the-last-letter/project.json` + `fixtures/meera-gating/project.json`

**Stages exercised in mocks:**

1. `runCharacterDesign` (mock PNG)
2. Studio decision → `advancePipeline` → `runReferenceSheet` (4 views)
3. Per-view QC pass injection + Studio approve
4. G1 record (Meera per-asset path) / expression eligibility (TLL `g1_only`)
5. `runExpressions` (mock semantic)
6. `runCostumeReference` (blocked until expression Studio approve in Meera test)
7. **Not exercised in single test to keyframes:** full `continuePastExpressions` chain through props → locations → scene → storyboard → keyframes (code exists; combine via CLI `advance` with flag in future sim)

## Completion point

| Scope | Stops at |
| --- | --- |
| Meera integration | Costume generated after expression Studio approvals |
| TLL integration | Expression stage policy + g1_only design selection |
| `advancePipeline` code | Can reach `keyframes` when `continuePastExpressions: true` |
| Production E2E | **Not run** — would need Asset Manager + Production API + paid providers |

## No fake assets

Historical `outputs/THE_LAST_LETTER/**` was **not** modified. All generation in tests uses `mkdtemp` stores.