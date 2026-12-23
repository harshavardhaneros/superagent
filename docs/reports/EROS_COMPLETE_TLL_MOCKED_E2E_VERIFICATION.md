# EROS — Complete TLL mocked end-to-end verification

**Scope:** Mocked provider + mocked semantic QC only. **No** writes to `outputs/THE_LAST_LETTER`, **no** paid provider calls.

## Test entry points

| Test | Path |
| --- | --- |
| Full pipeline | `tests/integration/tll-full-mocked-e2e.test.ts` |
| Helpers | `tests/helpers/tll-mocked-e2e-helpers.ts` |

## Stage execution summary (THE_LAST_LETTER)

| Stage | Function(s) | QC checklist version | Studio channel | Mocked pass |
| --- | --- | --- | --- | --- |
| Character design | `runCharacterDesign` | `character_design_v2_simple` | Not required for selection (`g1_only`) | Yes |
| Reference views (×4 ×2 chars) | `advancePipeline` → `runReferenceSheet` | `reference_view_v2_simple` | **Required** for TLL reference gates (`referenceViewCountsForG1`) | Yes |
| Expressions | `advancePipeline` (`autoStartExpressions`) | `v2_simple` | Separate from QC pass | Yes |
| Costumes | `runCostumeReference` | `costume_v1` | Required for `ready()` / storyboard | Yes |
| Props | `runPropReferences` | `prop_v1` | Required | Yes |
| Locations | `runLocationDesigns` | `location_v1` | Required | Yes (see note) |
| Scene keys | `runSceneKeys` | `scene_key_v1` | Required | Yes |
| Storyboard | `runStoryboardFrames` | `generic_stills_v1` | Required | Yes |
| Keyframes (first/middle/last) | `runKeyframeFrames` | `generic_stills_v1` | Required | Yes |
| G1 lock | `recordLookDevG1IfReady` | Package scan | Human reviewer string | Yes (temp store) |
| Studio handoff | `reviewPacket` + `writeDeliverableInventory` | — | Packet reflects `g1Locked` | Yes |

### Note: `location_v1` mandatory-gap behavior

First-pass `location_design` QC can report **fail** when semantic rows are `mustPass` but `checkable: false` (no approved location reference yet). The integration test uses **temp-store-only** `syntheticAuthoritativePass()` so downstream `ready()` / G1 package enumeration can be verified without changing production checklist versions.

## Verified behaviors

- **Lineage:** `parentAssetId` / `referenceAssetIds` on designs → refs → costumes; storyboard consumes approved refs.
- **QC invoked:** Every saved asset has `qc.json` (and registry metadata via `resolveTaskQcMetadata`).
- **Failure blocking:** Unapproved costumes block props; stale costume blocks storyboard generation.
- **`continuePastExpressions`:** With `autoStartExpressions`, stops at costume/props until costumes are studio-approved (no silent skip).
- **G1:** Under `g1_only`, mid-pipeline G1 is **not** written until the full look-dev + production-stills package QC-qualifies (`summarizeLookDevPackage`).
- **No duplicate paid jobs:** Re-run of props with same inputs returns `attempts: 0` when sources are current.

## Mocked vs live

| Concern | Mocked verification | Live verification still required |
| --- | --- | --- |
| Provider images | `patternedPng` + aspect-aware sizes | Nano Banana / model fidelity |
| Semantic QC | `mockSemanticPassAnswers` / side-aware evidence | Opus / vision host |
| Studio | HTTP `/api/decisions` (channel `studio`) | Real reviewer UX |
| G1 / costs / historical outputs | Ephemeral `mkdtemp` store only | Production ledger + `outputs/` |

## Result

**350/350** unit + integration tests passing (includes this suite). Full mocked TLL production-stills path: **PASS** in ephemeral store.