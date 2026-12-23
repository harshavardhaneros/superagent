# All agent skills and runtime audit

**Date:** 2026-12-17  
**Finding:** `plugin/eros/**/*.md` skills and agents are **contracts for the Cursor/Claude plugin host**. The **Node image pipeline does not load, parse, or enforce `SKILL.md` at runtime.**

---

## Runtime truth

| Layer | What runs | Loads SKILL.md? |
|-------|-----------|-------------------|
| `src/cli/main.ts`, `src/workflows/*`, `src/qc/*` | Deterministic TypeScript workflows | **No** |
| `plugin/eros/` | Agent definitions for external orchestrator | N/A (host loads if configured) |
| `runtime/llama-cpp-cpu/**/SKILL.md` | Unrelated llama.cpp UI/tooling | **Not** part of EROS image plugin |

**Evidence:** `rg 'SKILL\.md|loadSkill' src/` → no matches (2026-12-17).  
`docs/architecture.md` lines 25–27: plugin markdown is behaviour contract; TypeScript is the prototype runner.

Enforcement is **server-side**: `buildImageChecklist`, `assessStoredImage`, `enforce.ts`, `gates.ts`, `STILL_IMAGE_REPAIR_POLICY`, `PaidExecutionAuthRegistry`.

---

## EROS plugin inventory (`plugin/eros/`)

### Skills (`SKILL.md`)

| Skill path | Registered in plugin? | Loaded by Node runtime? | Primary responsibilities |
|------------|----------------------|-------------------------|-------------------------|
| `skills/character-design/SKILL.md` | `plugin.json` surface (v0.3) | No | 3–4 design options, QC, human pick |
| `skills/reference-sheets/SKILL.md` | Same | No | Four views from approved design |
| `skills/expressions/SKILL.md` | Same | No | Per-expression images, v2_simple QC, repair cap **(skill says 4; server `maxAttempts: 3`)** |
| `skills/costumes/SKILL.md` | Same | No | Story-day costume stills |
| `skills/props/SKILL.md` | Same | No | Prop reference images |
| `skills/locations-and-scene-keys/SKILL.md` | Same | No | Location + scene key stills |
| `skills/keyframes/SKILL.md` | Same | No | Keyframe stills |
| `skills/storyboard-frames/SKILL.md` | Same | No | Storyboard frames |
| `skills/prompt-image/SKILL.md` | Same | No | Prompt/recipe conventions |
| `skills/qc-judgement/SKILL.md` | Same | No | Verdict vocabulary, evidence rules |
| `skills/image-qa/SKILL.md` | Same | No | Technical + task QC pointers |
| `skills/qc-judgement/references/lessons.md` | Referenced by skill | No | QC lessons |

### Agents (`agents/*.md`)

| Agent file | Skill alignment | Runtime equivalent |
|------------|-----------------|-------------------|
| `image-production-coordinator.md` | Orchestration | `routeDeliverable`, `advancePipeline` (`src/workflows/run.ts`, `advance.ts`) |
| `character-designer.md` | character-design | `runCharacterDesign` |
| `reference-sheet-maker.md` | reference-sheets | `runReferenceSheet` |
| `expression-maker.md` | expressions | `runExpressions` |
| `costume-designer.md` | costumes | `runCostumeReference` |
| `prop-designer.md` | props | `runPropReferences` (`deliverables.ts`) |
| `location-scene-designer.md` | locations-and-scene-keys | `runLocationDesigns`, `runSceneKeys` |
| `storyboard-maker.md` | storyboard-frames | `runStoryboardFrames` |
| `keyframe-maker.md` | keyframes | `runKeyframeFrames` |
| `qc-reviewer.md` | qc-judgement | **`assessStoredImage` + optional `createWorkflowVisionReviewer`** — **contradiction:** agent text says *no remote vision API*; code **does** call Gemini when authorized |
| `image-qc-reviewer.md` | image-qa | Deterministic `technical-v2.ts`, `measureImage` |

### Commands (`commands/*.md`)

CLI mirrors: `generate-character.md`, `generate-expressions.md`, etc. → `npm run eros -- <command>` in `src/cli/main.ts`.

---

## Pipeline roles → enforcement map

| Stage | Plugin agent/skill | Enforced by (code) | Task checklist |
|-------|-------------------|--------------------|----------------|
| Story / project | *(none in plugin)* | Manual `project.json` + `validateWorldBible` | N/A |
| Character design | character-designer / skill | `runCharacterDesign` → `persist` | `character-design-checklist.ts` |
| Reference views | reference-sheet-maker | `runReferenceSheet` | `reference-view-checklist.ts`, `view-qualification.ts` |
| Expressions | expression-maker | `runExpressions` | `expression-checklist.ts` (`v2_simple`) |
| Costumes | costume-designer | `runCostumeReference` | `costume-checklist.ts` |
| Props / locations / scene keys | prop / location-scene | `deliverables.ts` | `prop/location/scene-key-checklist.ts` |
| QC judgement | qc-reviewer | `assessStoredImage`, `writeIndependentQc`, `enforce.ts` | `task-qc-registry.ts` |
| Technical QA | image-qa | `technicalChecks`, `measureImage` | CPU-only |
| Repair | skills + image-qa | `runRepairLadderForSlot`, `STILL_IMAGE_REPAIR_POLICY` | Failed items → targeted prompt |
| G1 package | *(coordinator skill mentions lock)* | `summarizeLookDevPackage`, `recordLookDevG1IfReady` | Package completeness |

---

## Per-agent audit questions

| Question | Answer |
|----------|--------|
| Project-specific assumptions in skills? | Skills reference “fixture” and approved views; **no** TLL character names in skills |
| Correct task checklist? | **Code** selects via `resolveTaskQcMetadata(deliverableType)` — skills document intent only |
| Reference lineage preserved? | **Yes in code** — `referenceAssetIds`, `parentAssetId`, `inputsHash`, `qc-evaluations` sha match |
| pass / fail / not_visible / not_applicable? | **Code:** `applicability.ts`; plugin agents document same |
| Human stop conditions? | `needs_person`, `workflowState`, Studio approval (`lookDevHumanGate`) |
| Skill conflicts? | **expressions/SKILL.md** attempt cap **4** vs server **3**; **qc-reviewer.md** “no vision API” vs `workflow-vision-reviewer.ts` |
| Instructions enforced? | **Only where duplicated in `src/qc` and `src/workflows`** |

---

## Unused / duplicate / outdated

| Item | Note |
|------|------|
| `runtime/llama-cpp-cpu/**/SKILL.md` | Out of scope for EROS image plugin |
| Duplicate QC narrative | Plugin `qc-reviewer` vs `createWorkflowVisionReviewer` — divergent |
| `image-qc-reviewer.md` vs `qc-reviewer.md` | Split technical vs semantic; merged in `persist()` path |

---

## Recommended corrections

1. Document officially: **SKILL.md = operator/LLM host; `src/qc` = source of truth.**  
2. Align **repair attempt cap** in `expressions/SKILL.md` with `STILL_IMAGE_REPAIR_POLICY.maxAttempts` (3).  
3. Update `qc-reviewer.md` to describe **authorized Gemini vision** path or split “CPU-only” vs “paid vision” agents.  
4. Optional: CI check that each `agents/*.md` maps to a `run*` function (drift test).

---

## Test evidence skills are not runtime-loaded

`tests/unit/task-specific-qc.test.ts`, `tests/unit/semantic-reviewer.test.ts` exercise **TypeScript** QC only — no skill file I/O.