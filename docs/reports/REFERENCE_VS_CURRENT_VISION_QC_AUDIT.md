# Reference ZIPs vs current Gemini vision QC architecture

**Date:** 2026-12-17  
**ZIPs inspected:** `superagent-openspur-ours-main.zip`, `superagent-v2multi-main.zip` (extracted under `/tmp/eros-audit-zips/`).  
**No live API calls.**

---

## Conclusion (classification)

**Present in the reference but expanded in our implementation.**

- **v2multi** defines an **independent `qc-reviewer` agent** judging **`get_qc_packet`** (checklist + pictures + numbers, **never the generation prompt**). Semantic judgement is attributed to that **agent** (typically Claude in production MCP), with **deterministic** ffmpeg/ffprobe measurements and optional **FaceScorer** — not a documented **Gemini 3.1 Pro Preview vision API** for every still checklist item.
- **Openspur** packages focus on **contracts and Gemini image generation** (`packages/providers/src/gemini-image.ts`); no parallel still-image vision QC stack found in packages grep.
- **Current repo** adds **`executeVisionReview`** / **`createWorkflowVisionReviewer`** calling **`gemini-3.1-pro-preview`** (configurable via `EROS_VISION_QC_MODEL`) on workflow `persist()` when `--live --confirm-paid` and API key present — **justified** for identity/expression/costume semantics that CPU pixels cannot judge, but **not a straight port** of v2multi’s agent-only reviewer.

---

## v2multi reference — QC architecture

### Independent reviewer?

**Yes.** `production/BUILD_BRIEF.md`, `production/CLAUDE.md`, `plugin/plugins/eros/agents/qc-reviewer.md` (in ZIP tree).

### Uses Gemini for QC vision?

**Not as primary still-image checklist executor.**

| Component | Role | Model |
|-----------|------|-------|
| Intake / script parsing | `gemini-3.1-pro-preview` mentioned | Text multimodal intake (`BUILD_BRIEF.md` §48) |
| `get_qc_packet` | Server builds checklist + thumbnails | N/A |
| `qc-reviewer` agent | Answers checklist from packet | **Host LLM** (agent), reviewer id `qc-reviewer` |
| `workers/qc.ts` | ffprobe, contact sheet, **FaceScorer** | Local/ffmpeg |
| `workers/qc-measure.ts` | Look/light/technical numbers | Deterministic |
| `record_qc_verdict` | Persists answers + evidence | DB (`qc_reviews`) |

**Evidence:** `production/apps/production/src/workers/qc.ts` header — face score via `FaceScorer`; no `generateContent` for checklist in that worker.

### Packet contents

- Generated image / frame / take pictures  
- Reference thumbnails (bounded)  
- Checklist from `rules/qc-checklist.ts`  
- **Prompt excluded** (`mcp/server.ts` rule 10)

### Structured verdict?

**Yes** — `rules/qc-verdict.ts`, `record_qc_verdict` v2 with per-item evidence (`production/apps/production/src/qc/review.ts`).

### Paid semantic QC?

Agent-driven review in full production; measurement jobs are infrastructure. **Not** “every image = Gemini vision API call” in v2multi QC workers.

---

## Openspur reference

| Question | Finding |
|----------|---------|
| Independent vision QC reviewer? | **Not found** in `packages/` QC sense; `production-tools.ts` has `reviewer` default `qc-reviewer` string only |
| Gemini | **`gemini-image.ts`** — image **generation** provider |
| QC stack | Film rules / text-band suggestions; not still look-dev packet reviewer |

---

## Current implementation — execution path

### Initialization / model selection

| File | Function | Detail |
|------|----------|--------|
| `src/config.ts` | `loadConfig` | `visionModel` default `gemini-3.1-pro-preview`; `visionQcMode` local vs gemini flag (unused in sole persist path — reviewer uses `authorized` boolean) |
| `src/qc/vision-model.ts` | `REFERENCE_V2_VISION_MODEL` | Documents alignment with v2 studio pin |
| `src/cli/main.ts` | `depsFor` | `visionAuthorized = live && --confirm-paid && apiKey` |
| `src/qc/workflow-vision-reviewer.ts` | `createWorkflowVisionReviewer` | Builds packet, `prepareVisionRequest`, `executeVisionPaidCall` |

### Who calls Gemini vision?

| Caller | When | Paid? |
|--------|------|-------|
| `persist()` in `src/workflows/run.ts` | Each saved generation if `semanticReviewer` provided | Only if `authorized` |
| `executeVisionPaidCall` (`src/cost/vision-gate.ts`) | Ledger reserve + `provider: gemini-vision` | Yes |
| Scripts `scripts/*vision*`, expression re-eval batch | Offline/batch | Documented in reports under `outputs/THE_LAST_LETTER/expression-vision-reeval/` |
| Studio HTTP GET routes | **No** | Read-only batch JSON |
| `assessStoredImage` without reviewer | **No** | `runtimeReady: false` → `not_visible` semantic items |

### Deterministic (local, free) checks

`src/qc/review.ts` — `measureImage`  
`src/qc/technical-v2.ts` — aspect, blank, watermark heuristics  
Always run in `assessStoredImage` before/at merge with semantic answers.

### Duplicate review?

| Layer | Overlap |
|-------|---------|
| CPU technical | Once per persist |
| Gemini vision | Semantic subset from `semanticItems(checklist)` |
| Plugin qc-reviewer (human/Claude) | **Not wired** in Node persist |
| Batch expression re-eval | Separate read-only dashboard path |

Repairs: **`persist()` again** after regeneration → **new vision call** if authorized (expected).

### Ledger / reservations

`src/cost/ledger.ts` — `gemini-vision` entries; `executeVisionPaidCall` integrates with `ProviderCallBook`.

---

## Comparison table

| Capability | Openspur | v2multi | Current |
|------------|----------|---------|---------|
| Deterministic technical QC | Partial / film rules | ffmpeg, Lab, loudness, etc. | `measureImage`, `technical-v2.ts` |
| Independent semantic reviewer | Not in still pipeline | `qc-reviewer` agent on packet | Gemini vision **or** disconnected semantic |
| Gemini vision API on stills | No | Not primary in `workers/qc.ts` | **Yes** when authorized |
| Exact model | N/A (gen: nano family in openspur) | Intake 3.1-pro-preview; QC agent model = host | `gemini-3.1-pro-preview` default |
| Reference-image comparison | N/A | Packet references | `referenceBytes` in vision payload |
| Checklist-driven | N/A | `buildChecklist` | `buildImageChecklist` + task modules |
| Structured verdict | N/A | `record_qc_verdict` | `QcReport` + `qc-evaluations` |
| Uncertainty | N/A | not_visible, needs_person | `not_visible`, `needs_person`, semantic unavailable |
| Repair integration | N/A | repair_take, regen | `STILL_IMAGE_REPAIR_POLICY`, ladder |
| Paid-call ledger | Partial contracts | DB provider_calls | `provider_calls.json` |

---

## Is paid Gemini vision unnecessary?

**No — not purely redundant**, given:

- Identity, expression, costume story-day, prop identity, location layout require **visual semantics** CPU checks cannot certify (`docs/architecture.md` originally used `needs_person` without vision).
- v2multi still requires an **independent multimodal judge** (agent); this repo **implements** that judge as **Gemini vision** in-process instead of a separate Claude `qc-reviewer` session.

**Risk:** **Dual documentation** (plugin says no vision API; code calls Gemini). **Risk:** calling vision on **every** persist when authorized — v2multi separates agent invocation from generation more strictly.

---

## Code excerpts (current)

```10:11:src/qc/gemini-reviewer.ts
/** Default independent vision model (reference v2: gemini-3.1-pro-preview). Not the Nano Banana generation model. */
export const QC_VISION_MODEL = REFERENCE_V2_VISION_MODEL;
```

```74:92:src/qc/workflow-vision-reviewer.ts
/**
 * Paid Gemini vision QC for workflow persist(). Skips the network when unauthorized.
 */
// ...
    if (!options.apiKey || !options.authorized) {
      return { runtimeReady: false, instruction, answers: disconnectedAnswers(items) };
    }
```

---

## Recommended corrections

1. Reconcile `plugin/eros/agents/qc-reviewer.md` with `workflow-vision-reviewer.ts`.  
2. Document when **Claude qc-reviewer** (plugin) vs **Gemini vision** (pipeline) should run in target architecture.  
3. Consider gating vision to **semantic items only** (already via `semanticItems`) — document cost model per deliverable type.