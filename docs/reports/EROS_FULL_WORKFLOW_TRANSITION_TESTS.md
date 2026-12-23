# EROS — Workflow transition tests

## Scenarios (mock-only — no provider spend)

### Successful flow

| Step | Evidence |
| --- | --- |
| Generate + technical pass | `patternedPng` mock provider; `technical-v2` on save |
| Semantic pass | `tests/helpers/v2-simple-semantic-mock.ts` + integration semanticReviewers |
| Verdict recorded | `qc.json` on asset; `qcQualifies` true |
| Stage approval | Studio `channel: studio` OR `g1_only` QC qualify for design |
| Next stage | `advancePipeline` → `runReferenceSheet` / `runExpressions` |
| Correct refs | `parentAssetId`, `referenceAssetIds` asserted in TLL integration |

### Failed QC

| Step | Evidence |
| --- | --- |
| Semantic fail | `workflow-gates.test.ts` `design-fail` mode |
| Blocked sheet | `runReferenceSheet` message / gate |
| Dependent blocked | `runExpressions` zero assets when G1 incomplete |

### Unresolved QC

| Step | Evidence |
| --- | --- |
| `not_visible` required item | `failNotVisibleQc` with `character_identity` (v2_simple) |
| Studio 409 | `unresolved not_visible reference cannot be Studio-approved` |
| No silent pass | `qcQualifies` false |

### Human approval / G1

| Rule | Evidence |
| --- | --- |
| QC pass ≠ G1 | `advancePipeline` message; `recordLastLetterG1IfReady` only when all chars complete + not `g1_only` |
| Scripted approve blocked | `workflow-gates.test.ts` — script channel cannot start sheet |
| `g1_only` | TLL fixture — `selectedDesign` without Studio when QC pass |

### Repair / budget

| Rule | Evidence |
| --- | --- |
| Attempt cap | `STILL_IMAGE_REPAIR_POLICY` (4) |
| Watermark ladder | `last-letter-repair-ladder.test.ts` |
| Lost response | `responseLost` flags — no duplicate provider call |
| Append-only Opus submissions | Out of scope for workflow mock tests |

## Integration test repair (audit side-effect)

**Baseline:** 331 pass / 12 fail (v2_simple mock drift).

**Cause:** Integration semantic mocks still targeted legacy items (`hair_style`, `appearance_proportions`, missing `design_matches_character_brief` evidence).

**Fix (tests only):** `tests/helpers/v2-simple-semantic-mock.ts` + updates to TLL pre-generation, repair-ladder, workflow-gates.

**Final:** **343 / 343 pass** (`npm test`, 2026-12-18) — no production code changed for QC logic.