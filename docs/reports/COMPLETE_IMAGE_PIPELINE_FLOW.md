# Complete image pipeline flow (implementation trace)

**Date:** 2026-12-17  
**Audience:** Developers and managers without reading source.  
**Legend:** ✅ implemented · 🧪 unit-tested · 🔗 integration-tested · 🌐 real provider verified · ❓ not verified end-to-end

---

## Simple numbered flow

1. **User provides a story** — ❓ **Not implemented in `src/`.** Stories arrive as **pre-built JSON fixtures** (`fixtures/*/project.json`) or external “Rishi/Charith” tooling (`docs/architecture.md`). CLI: `--fixture`.

2. **System creates a project** — ✅ **`projectFixtureSchema.parse`** (`src/schemas.ts`). 🧪 schema tests. No DB.

3. **Creative intelligence extracts entities** — ❓ **Out of band.** Fixture must already list `characters`, `scenes`, `shots`, `costumes`, `props`, `locations`, `expressions`.

4. **World Bible constructed** — ✅ Data lives in fixture. **`validateWorldBible(project)`** (`src/look/world-bible.ts`). 🧪 `the-last-letter-world-bible.test.ts`. Not auto-generated from prose.

5. **Deliverable planner** — ✅ Implicit: `requiredExpressions()`, `summarizeLookDevPackage()`, `advancePipeline()` iterate fixture arrays. No separate planner service.

6. **Character designs generated** — ✅ `runCharacterDesign` → provider → **`persist()`** (`src/workflows/run.ts`). 🔗 `character-workflow.test.ts`, Last Letter integration. 🌐 TLL real calls in `outputs/THE_LAST_LETTER/provider_calls.json` (design phase).

7. **Design QC** — ✅ `assessStoredImage` + task checklist (`character-design-checklist.ts`). 🔗 mocks. 🌐 with vision when live+authorized.

8. **Reference views generated** — ✅ `runReferenceSheet` from `selectedDesign`. Four views fixed. 🔗 integration.

9. **Reference QC** — ✅ `reference-view-checklist.ts`; TLL adds **`referenceViewStudioQualification`** (`view-qualification.ts`). Studio approval for TLL ref gates.

10. **Expressions generated** — ✅ `runExpressions`. 🔗 integration. 🌐 **Primary real-workflow verification** (expressions + vision re-eval batch on TLL).

11. **Expression QC** — ✅ **`v2_simple`** (`expression-checklist.ts`: identity + requested_expression + technical). 🧪 extensive. 🌐 batch under `outputs/.../expression-vision-reeval/`.

12. **Costumes** — ✅ `runCostumeReference`. 🔗 `deliverables.test.ts` (mock provider), `workflow-gates.test.ts` (Meera). ❓ limited real TLL costume verification.

13. **Props** — ✅ `runPropReferences` (`deliverables.ts`). 🔗 mock integration only.

14. **Locations** — ✅ `runLocationDesigns`. 🔗 mock.

15. **Scene keys** — ✅ `runSceneKeys`. 🔗 mock.

16. **Repair** — ✅ `runRepairLadderForSlot`, max **3** attempts (`repair-policy.ts`). 🔗 `last-letter-repair-ladder.test.ts`. 🌐 selective TLL repairs documented in ops reports.

17. **Look-dev package collection** — ✅ `summarizeLookDevPackage` (`lookdev-package.ts`). 🧪 `g1-lookdev-integrity.test.ts`.

18. **G1 eligibility** — ✅ `readLookDevPackageSummary`, `g1LocksDownstreamProduction` (`g1-integrity.ts`). `g1_only`: **`recordLookDevG1IfReady` only** (no reference-only G1). 🔗 G1 integrity tests.

19. **Human G1 approval** — ✅ Studio `recordLookDevG1IfReady` / decisions; hash-bound asset set. 🔗 tests. **`advancePipeline` does not auto-record G1** under `g1_only`.

20. **Downstream production blocked until G1** — ✅ `requestElementSources` throws without lock (`run.ts`). 🧪 G1 integrity test.

---

## Step detail table (look-dev through G1)

| Step | Agent (plugin) | Skill file | Main code | QC method | Paid provider | Auto-progress | Tested |
|------|----------------|------------|-----------|-----------|---------------|---------------|--------|
| Design | character-designer | character-design | `runCharacterDesign` | CPU + optional Gemini | Nano Banana + vision | Partial (`advancePipeline`) | 🔗🌐 |
| Ref sheet | reference-sheet-maker | reference-sheets | `runReferenceSheet` | View checklist + TLL studio qual | Same | ✅ g1_only QC path | 🔗 |
| Expressions | expression-maker | expressions | `runExpressions` | v2_simple + vision | Same | After ref gates (TLL all chars) | 🔗🌐 |
| Costume | costume-designer | costumes | `runCostumeReference` | costume checklist | Same | `continuePastExpressions` in advance | 🔗 mock |
| Props/loc/scene | prop/location-scene | props / locations-and-scene-keys | `deliverables.ts` | Task checklists | Same | advance tail | 🔗 mock |
| G1 | coordinator | *(implicit)* | `recordLookDevG1IfReady` | Package aggregate QC | No | Manual / explicit record | 🧪🔗 |

**Active skill at runtime:** none — see `ALL_AGENT_SKILLS_RUNTIME_AUDIT.md`.

---

## `g1_only` automation (current)

| Behavior | Status |
|----------|--------|
| QC pass selects design / allows sheet without per-asset Studio | ✅ `lookDevAssetAccepted` |
| Expressions without full G1 (TLL: after all char ref gates) | ✅ `advance.ts` |
| Auto repair on QC fail (bounded) | ✅ if `authorizeRepair` / live hooks |
| Auto `recordLookDevG1IfReady` on package complete | ❌ **not** in advance pipeline |
| Downstream before hash-bound G1 | ❌ blocked |

---

## Flow diagram (mermaid)

```mermaid
flowchart TD
  subgraph intake [Intake - out of band]
    Story[Story prose]
    Fixture[ProjectFixture JSON]
    Story -.-> Fixture
  end

  subgraph gen [Generation - src/workflows]
    Design[Character designs]
    Ref[Reference 4 views]
    Expr[Expression sets]
    Costume[Costumes]
    Prop[Props]
    Loc[Locations]
    SK[Scene keys]
    Fixture --> Design --> Ref --> Expr
    Expr --> Costume --> Prop --> Loc --> SK
  end

  subgraph qc [QC - src/qc]
    CPU[CPU technical]
    Vision[Optional Gemini vision]
    Persist[persist assessStoredImage]
    Design --> Persist
    Ref --> Persist
    Expr --> Persist
    Costume --> Persist
    Prop --> Persist
    Loc --> Persist
    SK --> Persist
    Persist --> CPU
    Persist --> Vision
  end

  subgraph gate [G1]
    Pkg[summarizeLookDevPackage]
    G1[recordLookDevG1IfReady]
  DNA[Downstream blocked]
    SK --> Pkg --> G1 --> DNA
  end

  NB[(Nano Banana)]
  Design --> NB
  Ref --> NB
  Expr --> NB
```

---

## Honesty note on verification

**Real provider workflow verification has reached expression sets on The Last Letter** (provider ledger + expression-vision-reeval artifacts). **Costumes through scene keys** are **implemented and mock-tested** but **not** reported as fully verified in a live TLL end-to-end run in repo evidence.

Storyboard/keyframes exist **after** scene keys in `advancePipeline` but are **post–look-dev** in this flow document’s G1 scope (G1 package in `lookdev-package.ts` stops at scene keys).