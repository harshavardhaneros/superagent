# Independent QC cost architecture audit (Phase 1)

**Date:** 2026-12-17  
**Repository:** `/devwork/harsha/super_agent`  
**No paid API calls during this audit.**

---

## Executive summary

| Component | Status |
|-----------|--------|
| Task-specific checklists | ✅ Implemented (`src/qc/*-checklist.ts`, `task-qc-registry.ts`) |
| Deterministic technical QC | ✅ `measureImage`, `technical-v2.ts`, merged in `assessStoredImage` |
| Local independent semantic reviewer | ✅ **`collectSemanticAnswers`** + **Qwen3-VL-8B** via `llama-mtmd-cli` (CPU) — **runtime state `available` on this host** |
| Default workflow semantic path | ❌ **`persist()` defaults to `createWorkflowVisionReviewer` (Gemini)** when CLI attaches deps; local path exists but was not default |
| FFmpeg / ffprobe | ✅ **Installed** (`/usr/bin/ffmpeg`, `/usr/bin/ffprobe`); **not used in `src/` today** |
| FaceScorer | ❌ **Not in repo**; v2multi ships `UnconfiguredFaceScorer` (null scores) |
| Paid Gemini vision | ✅ `gemini-reviewer.ts`, `executeVisionPaidCall` — gated by `--live --confirm-paid` + API key today |
| Reference ZIP qc-reviewer | v2multi: **Claude agent** on `get_qc_packet` + ffmpeg numbers + unconfigured face scorer |

**Planned direction:** Default `persist()` to **local CPU reviewer**; isolate Gemini behind explicit paid mode; add ffprobe helper + FaceScorer interface (unconfigured); append-only re-QC batches.

---

## Current QC execution flow

1. Generation → `persist()` (`src/workflows/run.ts`)  
2. `buildImageChecklist` from deliverable + project  
3. Optional `deps.semanticReviewer` (today: **Gemini** from CLI)  
4. `assessStoredImage` (`enforce.ts`) — merges technical + semantic answers → verdict  
5. `writeIndependentQc` → `assets/<id>/qc.json` + `qc-evaluations/<id>.json`

**Read-only Studio:** loads stored QC; expression dashboard reads batch JSON — **no persist on GET** (verified in `server.ts` routes).

---

## Paid API invocation paths

| Path | Trigger |
|------|---------|
| `createWorkflowVisionReviewer` → `executeVisionPaidCall` → `executeVisionReview` | `--live --confirm-paid` + `NANO_BANANA_*` API key |
| `workflow-vision-reviewer.ts` direct `executeVisionReview` | Same, when no ledger |
| Batch scripts `scripts/*vision*`, `expression-vision-reeval` | Manual CLI (out of default persist) |
| Image generation (Nano Banana) | Separate from QC; unchanged by this task |

**Default today:** `authorized: false` → Gemini path returns `runtimeReady: false` and `not_visible` semantics — **still invokes reviewer stub, not local model**.

---

## Local vision model (verified)

| Item | Value |
|------|--------|
| Model | **Qwen3-VL-8B-Instruct** GGUF Q4_K_M + mmproj Q8_0 |
| Interface | `src/qc/semantic-reviewer.ts` → `collectSemanticAnswers` → `runMtmdReview` |
| Binary | `runtime/llama-cpp-cpu/build/bin/llama-mtmd-cli` |
| Inspection | `inspectLlamaRuntime()` → **`state: "available"`** (2026-12-17) |
| User constraint | User asked Qwen2.5-VL-7B — repo documents **Qwen3-VL-8B**; **no download**; use existing stack |

**Blocker if model missing:** `collectSemanticAnswers` returns `runtimeReady: false` and `not_visible` — **must not fall back to paid Gemini**.

---

## FFmpeg

- **Available on host:** yes  
- **Repo usage:** none in `src/`  
- **Applicable:** video takes (post–look-dev), corrupt media probe; stills remain `measureImage` (PNG/JPEG)

---

## FaceScorer

- **Repo:** absent  
- **v2multi reference:** `production/apps/production/src/qc/face.ts` — `UnconfiguredFaceScorer` + `MockFaceScorer` (tests only)  
- **Policy:** port interface; **never invent scores**; null when unconfigured

---

## Reference ZIP independent reviewer

**v2multi:** Server builds packet → **`qc-reviewer` agent** (plugin) answers checklist with evidence → `record_qc_verdict`. No generation prompt. Semantic model = **host LLM**, not embedded Gemini vision API in `workers/qc.ts`.

**Openspur:** Image provider Gemini; no equivalent still QC packet stack in packages.

**Reusable:** packet/checklist separation (`independent.ts`), evidence rules (`validateIndependentVerdict`), single-item prompts (`singleItemInstruction`).  
**Adapt:** Our **in-process local Qwen** replaces Claude agent for automation; plugin `qc-reviewer.md` remains operator contract.

---

## Caching / duplicate evaluation

- **packetId** hashes checklist + asset bytes (`packetFingerprint`)  
- **qc-evaluations** stores evaluation per asset  
- **Gap:** persist did not skip inference when evaluation matches **sha256 + checklist version + reviewer config** — to be added

---

## Cost reduction expectation

| Mode | External vision cost |
|------|----------------------|
| Default after change | **$0** (local CPU inference only; electricity only) |
| Explicit `EROS_VISION_QC=gemini` + auth | Same as today |

**Limitations:** Local reviewer slower (~seconds–minutes per item); CPU RAM; single concurrent inference (`RUNTIME_LIMITS.concurrency: 1`); FaceScorer unavailable until a real embedding backend is approved.

---

## Implementation risks

1. Local inference timeout on large batches  
2. Plugin doc drift (`qc-reviewer.md` says no vision API)  
3. Historical `qc.json` used `vision` source for Gemini runs — **append-only** re-QC preserves them  
4. Face similarity not a substitute for full identity checklist

---

## Phase 1 complete

Proceeding to implementation per task Phases 2–8.