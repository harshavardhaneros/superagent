# THE LAST LETTER — fresh example readiness

**Date:** 2026-12-17  
**Status:** Prepared and validated (no-cost only). **No image generation executed.**

## Selected fresh example

| Field | Value |
| --- | --- |
| Project | `THE_LAST_LETTER` |
| Recommended path | New **`neutral`** expression for one character (e.g. Kavya) reusing approved design `ast_0c19519e…` and existing reference sheets |
| Rationale | Lowest-cost stage after vision QC is proven; avoids redesign |

## Stage plan

1. Design options / selection — skip if reusing approved designs  
2. Reference sheets — already approved for Arjun/Kavya  
3. **Expression_set** — target stage (`v2_simple` Claude Opus QC)  
4. Costumes / props / locations — per shot SCENE_01–04 when advancing  
5. Scene keys / storyboard / keyframes — per fixture flags  
6. **G1 Look & Voice Lock** — human approval only (`lookDevApprovalGate: g1_only`)

## QC integration (verified)

| Mechanism | Status |
| --- | --- |
| Technical QC on store | `assessStoredImage` / deterministic |
| Semantic QC | `claude_code_opus` + MCP image delivery (**live-proven** 2026-12-17) |
| Pass advances pipeline | `advancePipeline` when eligibility satisfied |
| Fail / needs_person blocks dependents | **TEST** `tests/unit/workflow-qc-gates.test.ts` (4/4 pass) |
| G1 auto-approval | **Never** |

## Preconditions now satisfied

- [x] MCP images visible to Opus reviewer  
- [x] `character_identity` checkable with TLL reference sheets  
- [x] Evidence length validator fixed (8–400 chars, explicit error)  

## Still required before live generation

- [ ] Explicit Nano Banana / generation spend authorization  
- [ ] Generation ledger policy for TLL dev caps  
- [ ] Optional: restart dashboard on port **4183** with `--batch tll_smoke_reqc_…` for accurate per-batch cost display (process not restarted in this task)

## Generation executed

**NO**