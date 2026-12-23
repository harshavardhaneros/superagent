# Kavya scar repair smoke — execution

**Campaign:** `tll_repair_campaign_2026-12-18_audit`  
**Parent:** `ast_0c19519e-2b15-4ce3-856c-702e3e5f3847`  
**Child:** `ast_f4a114d0-44f3-4fc5-92c9-a0860b8ef588`  
**Result JSON:** `outputs/THE_LAST_LETTER/repair-campaigns/tll_repair_campaign_2026-12-18_audit/repairs/kavya-scar-smoke-result.json`

## Generation (one attempt)

| Field | Value |
|---|---|
| Workflow | `runCharacterRevision` (parent image attached as identity reference) |
| Provider / model | Nano Banana · `gemini-nano-banana-3` |
| Provider call ID | `bbd74c6e-a5b3-4a2a-933f-fe96d9fb0cf2` |
| Targeted patch | **Not supported** (`STILL_IMAGE_REPAIR_POLICY.targetedPatchSupported=false`) — full-frame edit with parent reference |
| `finalCostUsd` (ledger) | **$0.04138950** |
| Duration | ~10.6s |

## Technical QC (child)

All mandatory checks **pass** (watermark **v2**, 864×1152 3:4, readable PNG).

## Post-repair Opus (`character_design_v2_simple`)

| Item | Verdict | Confidence |
|---|---|---|
| `character_traits_and_marks` | pass | 0.88 |
| `character_design_consistency` | pass | 0.88 |

**Submission:** `qcsub_1797591624138_ast_f4a1` · **workflow:** clear · **overall:** pass

## Costs

| Phase | USD |
|---|---:|
| Generation | 0.04139 (ledger `finalCostUsd`) |
| Opus re-QC | 0.11025 (`providerReportedTotalUsd`) |
| **Lifecycle total** | **~0.14553** |

Parent hash unchanged: `c57e6e3cf6e4680243ba0a60bba42b89f0e680b31337b2cb0d2e66d94739c091`