# v2multi vs EROS QC — comparison and proposed design (Phases 2–3)

**Date:** 2026-12-17  
**Prerequisite:** `V2MULTI_QC_ARCHITECTURE_DEEP_DIVE.md`  
**Status:** Inspection and design only — **no implementation changes** in this step.

---

## 1. Current EROS architecture (verified in tree)

### Execution path (workflow `persist()`)

1. `buildImageChecklist` (`checklist-v2.ts` + task builders: character design, reference views, expressions, costume, prop, location, scene key).
2. Optional **semantic reviewer hook** (`semanticReviewer` on `run.ts` deps).
3. `assessStoredImage` (`enforce.ts`): CPU **technical** checks + merge semantic answers + `buildIndependentPacket` + `validateIndependentVerdict`.
4. `writeIndependentQc` + optional `writeQcProvenance` (cache key: hash + checklist version + `reviewerConfigurationId`).
5. Optional `faceScorerFor` after QC (provenance only today; does not override semantic verdict in `assessStoredImage`).

### Default semantic reviewer (CLI `depsFor`)

| Condition | Reviewer |
|-----------|----------|
| Default | `createWorkflowIndependentReviewer` → `collectSemanticAnswers` → `runMtmdReview` (**Qwen3-VL-8B** CPU, `llama-mtmd-cli`) |
| `EROS_VISION_QC=gemini` + `EROS_ALLOW_PAID_VISION_QC=true` + `--live --confirm-paid` + API key | `createWorkflowVisionReviewer` (Gemini vision API) |

Config: `src/config.ts` (`visionQcMode`, `allowPaidVisionQc`).

### Packet / evidence (EROS)

| Mechanism | File | Notes |
|-----------|------|--------|
| Independent packet | `independent.ts` `buildIndependentPacket` | `level: image_asset`, checklist + technical + image labels |
| Legacy reviewer request | `packet.ts` `getQcPacket` | SCREEN-LEFT/RIGHT crops, technical results — used by evaluate/calibration |
| Payload helper | `reviewer-host.ts` `buildReviewerPayload` | Documents that **in-process plugin agent is not started**; Gemini quoted as paid path |

### Deterministic QC

- **`measureImage`** / `technical-v2.ts` via `assessStoredImage` (aspect ratio, blank, text bands, watermark heuristics, decode).
- **`probeStillImage` / `probeMediaFile`** (`media-probe.ts`) — images via decode; non-image via ffprobe when installed.

### FFmpeg

- **Not** used in still `persist()` path.
- **Available** on host; `probeMediaFile` uses ffprobe for video-like MIME types.

### FaceScorer

- `face-scorer.ts` — ported from v2multi pattern: `UnconfiguredFaceScorer` + `MockFaceScorer`; `faceComparisonApplicable` for character deliverables only.

### Plugin contract

- `plugin/eros/agents/qc-reviewer.md` — says **no vision model**; contradicts default **Qwen** automation and optional Gemini.

### Re-eval batch

- `scripts/independent-qc-reeval.ts` — append-only under `independent-qc-reeval/`; calls `collectSemanticAnswers` + `assessStoredImage` directly.

### Task-specific checklists (authoritative)

| Task | Builder | Version constant |
|------|---------|------------------|
| Character design | `character-design-checklist.ts` | `character_design_v1` |
| Reference views | `reference-view-checklist.ts` | `reference_view_v1` |
| Expressions | `expression-checklist.ts` | `v2_simple` = identity + expression only |
| Costumes | `costume-checklist.ts` | `costume_v1` |
| Props | `prop-checklist.ts` | `prop_v1` |
| Locations | `location-checklist.ts` | `location_v1` |
| Scene keys | `scene-key-checklist.ts` | `scene_key_v1` |

Registry: `task-qc-registry.ts`.

---

## 2. Comparison table

| Capability | v2multi reference (verified) | Current EROS (verified) | Required action |
|------------|------------------------------|-------------------------|-----------------|
| **Independent reviewer identity** | `qc-reviewer` plugin agent; `reviewer: "qc-reviewer"` in verdict | Same reviewer id in `IndependentVerdict`; hook is **in-process function**, not plugin spawn | **Decide:** default automation should match v2multi (**agent records verdict**) or stay embedded (**Qwen/Gemini hook**) |
| **Reviewer execution** | Host multimodal LLM via MCP `get_qc_packet` images | **Qwen3-VL-8B** CPU per checklist item (`semantic-reviewer.ts`) | **Decide:** remove Qwen from **default** only if agent-or-defer path is acceptable for batch QC |
| **Packet API** | MCP `get_qc_packet` + image parts | `buildIndependentPacket` + bytes in workflow; `getQcPacket` for older evaluate path | **Adapt:** unify export shape (packet JSON + image bytes + provenance) for agent and scripts |
| **Generation prompt exclusion** | Packet + agent rules | `assertPromptAbsent`, `forbiddenText` in semantic path | **Preserve** |
| **Reference evidence** | Ordered pictures; refs first; 512px thumbs | Approved ref bytes in reviewer hook; optional **face crops** / `stitchedFace` for mark_side | **Compare:** EROS crops are stronger for marks; align **order** with v2multi (refs before target) |
| **Deterministic measurements** | Rich ffmpeg + look/lighting/black/frozen + ffprobe on takes | CPU `measureImage` technical set; limited ffprobe helper | **Reuse v2multi patterns** when video QC is added; **retain** EROS still heuristics |
| **FFmpeg** | Central to `qctools` worker | Optional ffprobe only in `media-probe.ts` | **Replicate** worker-style jobs when EROS processes video takes; not required for still-only parity |
| **FaceScorer** | Video take vs refs; gates `select_take` | Still-image interface; unconfigured; provenance field | **Investigate** real backend with owner approval; **do not** gate still G1 on mock scores |
| **Task-specific checklists** | Shot/scene/film fact items (`QcItem.check`) | Deliverable-type checklists (7 tasks) | **Preserve EROS checklists** — do not replace with v2multi film checklist |
| **Result aggregation** | `answerProblems` + `reviewProblems` + `big_flaw` / `small_flaw` | `validateIndependentVerdict` + `verdictFrom` + `workflowState` (`needs_person`) | **Preserve EROS verdict vocabulary**; map v2multi overall only at agent boundary if needed |
| **Human escalation** | `face_unconfirmed`, checkpoint listening, `record_qc_miss` | `needs_person`, studio approval, mark-side inspection helpers | **Preserve** EROS workflow states |
| **Paid API dependency** | Agent (Claude) when used; no Gemini in worker | Optional Gemini; default local Qwen (no external API) | **Eliminate paid default** — align with v2multi *pattern* (agent), not necessarily Qwen |
| **Caching** | `packet_id` / `op_id` on verdict | `readCachedQcEvaluation` by hash + checklist + config id | **Preserve** EROS cache |
| **Persistence** | Postgres `qc_reviews` | `assets/*/qc.json`, `qc-evaluations/`, batch dirs | **Preserve** append-only re-QC |

---

## 3. Verified vs unverified

| Claim | Status |
|--------|--------|
| v2multi semantic QC uses Claude agent + MCP images | **Verified** (`qc-reviewer.md`, `mcp/tools/qc.ts`, `workers/qc.ts` header) |
| v2multi worker does not call Gemini for checklist | **Verified** (no vision API in `workers/qc.ts`) |
| FaceScorer in ZIP is unconfigured only | **Verified** (`qc/face.ts`) |
| DeepFace weights included in ZIP | **Verified absent** (doc mention only) |
| EROS default CLI uses Qwen | **Verified** (`cli/main.ts`, `workflow-independent-reviewer.ts`) |
| EROS plugin agent loads at Node runtime | **Unverified / likely false** (prior audit: SKILL.md not loaded by Node — agent is operator contract) |
| Claude agent can replace Qwen with equal accuracy on EROS checklists | **Unverified** — requires Phase 7 comparison |
| v2multi reproduction with zero multimodal inference for semantic items | **False** — would only cover technical + face + `not_visible` / `needs_person` |

---

## 4. Checklist item → evidence source (EROS target mapping)

Technical items (`image_readable`, `aspect_ratio`, `not_blank`, `no_unwanted_text`, `no_watermark`, …) → **`image_measurement`** (`measureImage`).

| Semantic family | Typical items | Primary source | Secondary |
|-----------------|---------------|----------------|-----------|
| Character design | identity, marks, age, hair, style bible | **Independent reviewer** (images + refs) | FaceScorer when face visible + configured |
| Reference views | identity, marks, view correctness | Independent reviewer | Deterministic resolution/aspect |
| Expressions (`v2_simple`) | `character_identity`, `requested_expression_present` | Independent reviewer only | — |
| Costume / prop / location | match cards, colours, layout | Independent reviewer | Technical readability |
| Scene keys | composition, lighting, continuity hints | Independent reviewer | Technical |
| Unconfigured project facts | `checkable: false` gaps | **None** — workflow gap, not pass | Human fills bible |

**Rule:** A tool may **inform** evidence but must not mark unrelated items pass (e.g. FaceScorer ≠ costume pass).

---

## 5. Proposed v2multi-style architecture for EROS (Phase 3 design — not implemented)

### Design principle

Reproduce v2multi **separation of concerns**:

```
Server builds packet (checklist + technical + bytes/metadata)
        ↓
Deterministic layer (measureImage, ffprobe jobs, FaceScorer when applicable)
        ↓
Semantic layer: qc-reviewer judges packet (multimodal) OR explicit deferral
        ↓
validateIndependentVerdict + persist (unchanged semantics)
```

### A. Independent `qc-reviewer` (faithful)

1. **Expose** a stable **`getQcPacketForAsset(assetId)`** API (CLI + review server) returning:
   - `buildIndependentPacket` JSON
   - image bytes list (target, refs, crops) in v2multi order
   - measured technical results
   - **no** generation prompt
2. **Default workflow `persist()`** for semantic items:
   - **Option A (v2multi-faithful):** run technical QC only; set `semanticRuntimeReady: false`; answers use placeholders; `workflowState` → `needs_person` until operator/agent submits verdict via **`recordIndependentQcVerdict`** (new thin wrapper over existing validation).
   - **Option B (hybrid):** keep **optional** automated reviewer behind `EROS_SEMANTIC_REVIEWER=local_qwen|agent|none` with default **`none`** or **`agent`** per product decision — **not** both Qwen and agent in default path.
3. **Plugin `qc-reviewer.md`:** update to describe real paths (agent session OR authorized local/Gemini), matching v2multi “inspect pictures in packet.”

**Do not claim model-free QC.** If default is Option A, batch semantic items stay unresolved until agent/human acts.

### B. Qwen3-VL (Phase 4 intent)

| If… | Then… |
|-----|--------|
| Product chooses **v2multi-faithful default** (agent/defer) | Move Qwen to `EROS_SEMANTIC_REVIEWER=local_qwen` optional; **do not delete** models or historical provenance |
| Product requires **unattended** semantic QC without cloud agent | Need **some** local multimodal judge — v2multi does not solve this without an agent; Qwen is one option, not a v2multi requirement |

**Do not replace Qwen with Gemini by default.**

### C. Deterministic + FFmpeg

- Keep **`measureImage`** for stills.
- Add **job module** (future) mirroring `qctools` when EROS stores video takes: contact sheet, key frames, `detectLimits` port selectively.
- Use existing **`probeMediaFile`** for integrity gates.

### D. FaceScorer

- Keep **`UnconfiguredFaceScorer`** as production default.
- Before any real backend: document dependency, license, size, CPU/GPU, threshold calibration plan (mirror v2multi budget `face_threshold`).
- Wire score into **checklist evidence** for applicable character items only when `configured: true`.

### E. Task-specific checklists

- **No change** to item definitions or `v2_simple` expression rule.
- Packet builder must call **`buildImageChecklist`** + `resolveTaskQcMetadata` for every asset.

### F. Paid isolation

- Gemini remains opt-in (existing flags).
- Agent path: operator-controlled (Cursor), not `persist()` surprise charges.
- Re-QC dry-run: inventory only (Phase 8) until validation doc exists.

---

## 6. Gap analysis — can v2multi replace Qwen?

| Need | v2multi provides | Without Qwen or agent |
|------|------------------|------------------------|
| Semantic checklist answers | Agent multimodal | **No** — only `needs_person` / placeholders |
| Automated batch re-QC | Not in reference (agent per target) | Requires **local VL** or **paid API** or accept deferral |
| Technical QC | Yes | Yes |
| Face similarity | Interface only | Null scores |

**Conclusion:** Reproducing v2multi **architecture** does not require Qwen. Reproducing v2multi **automation** for unattended semantic QC requires **some** multimodal judge — in v2multi that is the **agent LLM**, not ffmpeg.

---

## 7. Recommended decision points (for user before Phase 4+)

1. **Default semantic path:** `defer_to_agent` (v2multi-faithful) vs `local_qwen` (current) vs `none` (technical-only default).
2. **Batch re-QC:** allowed to run with placeholders + `needs_person`, or blocked until agent verdict API exists?
3. **FaceScorer:** pursue DeepFace/other with explicit approval, or stay unconfigured?
4. **Video QC:** scope now or still-image-only for this milestone?

---

## 8. Next steps (strict order — not started here)

| Phase | Action |
|-------|--------|
| 4 | Implement design after decision on default semantic path |
| 6 | Controlled per-task fixtures + mocks |
| 7 | Same-image Qwen vs agent comparison (`V2MULTI_STYLE_QC_VALIDATION.md`) |
| 8 | Re-QC dry-run inventory only |
| 9 | `V2MULTI_STYLE_QC_IMPLEMENTATION_REPORT.md` |

**Phases 1–2 and proposed design complete. No code changes made for this task step.**