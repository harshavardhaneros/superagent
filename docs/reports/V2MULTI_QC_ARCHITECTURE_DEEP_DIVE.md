# v2multi QC architecture — deep dive (Phase 1)

**Source archive:** `superagent-v2multi-main.zip` (extracted under `.reference/v2multi/superagent-v2multi-main/` for inspection only)  
**Spec:** `production/docs/qc-v2.md` (owner spec, 4 Dec 2026)  
**Method:** Traced server code, MCP tools, workers, plugin agents/skills — not README-only inference.

---

## Executive summary

v2multi QC is a **three-layer** system:

| Layer | Who runs it | What it judges |
|--------|-------------|----------------|
| **Packet + checklist** | Node production server (`buildPacket`, `rules/qc-checklist.ts`) | Facts from cards, scene states, plan — never the generation prompt |
| **Numbers + pictures prep** | `qctools` worker (`workers/qc.ts`, `workers/qc-measure.ts`, `workers/ffmpeg.ts`) | ffprobe/ffmpeg measurements, resized frames, contact sheets; optional **FaceScorer** on video |
| **Semantic checklist answers** | **`qc-reviewer` plugin agent** (host LLM, multimodal) via MCP | Each checkable item: `pass` / `fail` / `not_visible` + evidence |

The reference architecture is **not model-free**. Semantic QC requires a **multimodal judge**; in v2multi that judge is the **hosted agent model** (agent YAML: `model: fable`), not an embedded GGUF in the QC worker. The worker explicitly does **not** call a vision API for checklist items.

**Qwen3-VL is not part of v2multi.** Reproducing v2multi faithfully means reproducing **agent + packet + MCP**, not shipping another local VL model.

---

## 1. Entry: how an asset enters QC

### Production pipeline (film)

1. A frame, take, scene cut, or master reaches a gate (e.g. after `generate_first_frame`, after a video take is measured, after `assemble_scene`, before checkpoint 4).
2. An operator or automation spawns the **`qc-reviewer`** agent with only: `project`, `level` (`frame` | `take` | `scene` | `film`), and target (`take_id`, `shot_code`, or `scene_code`).
3. The agent calls MCP **`get_qc_packet`** (`production/apps/production/src/mcp/tools/qc.ts`).
4. If pictures/numbers are not ready, the server **queues** `qctools` jobs (`enqueue('qctools', …)`) and refuses with `not_ready` until measurements finish.
5. The agent inspects returned JSON + **image attachments**, answers every checkable checklist item, returns JSON for **`record_qc_verdict`**.
6. Server validates answers (`rules/qc-verdict.ts`), persists `qc_reviews`, updates take verdict, selection gates, optional review notes on failed scene/film items.

### Levels

| Level | Target | Primary artifact |
|--------|--------|------------------|
| `frame` | First/last frame take | Still ~768px (`qc_frame`) |
| `take` | Video/repair/lipsync take | Contact sheet + key frames + face score |
| `scene` | Scene cut | Side-by-side cut pairs |
| `film` | Master | Continuity ledger pairs + waveforms |

**EROS still-image workflow is analogous at `image_asset` level** but lives in a different repo layout; v2multi does not define `character_design` / `expression_set` deliverable types — it uses shot/take/scene cards instead.

---

## 2. QC packet assembly

### Core builder

- **`buildPacket`** — `mcp/tools/qc.ts` → delegates to `packetTake` / `shotPacket` / `scenePacket` / `filmPacket` in `qc/packet.ts`.
- **`packet_id`** — hash of level, target, checklist, numbers, and evidence identity (`packetId()` in `rules/qc-checklist.ts`). Verdict must name current `packet_id` or server refuses `conflict`.
- **`own_id`** — hash without neighbouring takes (for selection currency).

### Packet contents (`GetQcPacketOutput`, `prod-shared/tools-qc.ts`)

| Field | Role |
|--------|------|
| `checklist` | `QcItem[]`: id, `check` kind, `expected`, `must`, `side`, `checkable`, `why_not`, optional `number`, optional `shots` |
| `numbers` | Measured values (technical, look, lighting, face_match, loudness, …) |
| `pictures` | Labels + kinds (`contact_sheet`, `key_frame`, `reference`, `neighbour`, `waveform`) |
| `creative_reference` | Shot purpose, dialogue, scene notes (story lock — expectations, not generation prompts) |
| `playback` | Studio asset + in/out ms when applicable |
| `neighbours` | Prev/next shot frames for take/scene context |
| `instructions` | `PACKET_INSTRUCTIONS` constant |
| `not_checkable` | Gaps derived from checklist |

### Pictures (evidence bytes)

- Built as `PacketPicture[]` with lazy `load()` callbacks (`qc/packet.ts`).
- **`packetAnswer`** loads each picture, base64-encodes for MCP content (`packetAnswer` at `qc/packet.ts:449`).
- **References:** Studio thumbnail first; else QC-job 512px ref copy in `WORK_DIR/qc`; else queue remake — **never send full-size originals**.
- **Take stills:** key frames + contact sheet from `qcScores` row (`keptOf`), version-gated by `QC_DATA_V`.

### Prompt exclusion

Packet construction and facts builders (`rules/qc-checklist.ts` header) are pure and **must not** embed generation prompts. Agent instructions (`plugin/.../agents/qc-reviewer.md`) forbid using prompts as evidence.

---

## 3. Independent reviewer (`qc-reviewer`)

### Definition

- **File:** `production/plugin/plugins/eros/agents/qc-reviewer.md`
- **Tools:** `mcp__plugin_eros_eros__get_qc_packet` only (read packet; verdict via session → `record_qc_verdict` tool from producer session per `skills/qc-judgement/SKILL.md`).
- **Model:** `fable` (host-configured Claude-family agent — multimodal in Cursor/Claude Code).

### Invocation mechanism

1. **Not** invoked from `workers/qc.ts`.
2. Invoked by **orchestrator session** (human or automation) spawning subagent with JSON selector only.
3. Agent **calls MCP** → receives structured packet + **binary images** as separate MCP image parts (`mcp/tools/qc.ts:225`).
4. Agent outputs **strict JSON** (`answers`, `overall`, `packet_id`, `reviewer: "qc-reviewer"`).
5. Session calls **`record_qc_verdict`** — server re-builds packet under lock, runs `reviewProblems` / `answerProblems`.

### Independence from generation

- Separate agent identity and instructions (“you did not make it”).
- Packet excludes maker prompt; agent told to ignore extra message text.
- Server-side validation does not trust generator output.

### Does it use a separate vision model?

**Yes, implicitly:** the **agent runtime’s multimodal LLM** inspects images. There is **no** second “vision microservice” in the worker tree. The worker file header states Claude judges; code measures.

### Can it inspect images directly?

**Yes.** MCP returns images alongside JSON. Agent is instructed to look at references first, then target frames/contact sheet.

### Paid API dependency

- **Workers:** free (`qctools` comment: “Free: nothing is charged”).
- **Semantic layer:** uses **host agent API** (Anthropic/Claude when run in cloud agent products) — **paid per operator policy**, not Gemini `generateContent` in repo.
- **Face embeddings:** documented as future owner-approved library (`qc-v2.md` mentions `.deepface` on a machine); **code ships only `UnconfiguredFaceScorer`**.

---

## 4. Deterministic measurements

### Worker: `workers/qc.ts` + `workers/qc-measure.ts`

**`qc_take`** (video):

- Duration: `ffprobeDurationMs`, fallback MP4 header (`@eros/providers`).
- `probe()` — width, height, fps via ffprobe.
- **Contact sheet:** ffmpeg, 8 frames, 4×2, ~1024px (`CONTACT_SHEET`, `contactSheetArgs` in `rules/qc.ts`).
- **Key frames:** first/middle/last ~768px (`keyFrames`, `keyFrameArgs`).
- **Face score:** `deps.faceScorer.score({ video_sha256, video_path, reference_asset_ids, reference_paths, entity_codes })` — stored in QC scores; null if unconfigured.
- Reference thumbs ~512px via ffmpeg `refArgs`.

**`qc_frame`:** still extraction ~768px, probe dimensions.

**`qc_cut` / `qc_master`:** side-by-side pair images, continuity ledger walks (`ledgerPairs`, `pairArgs`).

**Sound / film:** loudness, stem levels, waveforms via ffmpeg/ffprobe (`sound-qc.ts`, `sound-measure.ts`).

**Failure:** `MeasureError` → job fails, `markQcFailed` — numbers are **not** silently omitted.

### Numbers schema: `rules/qc-numbers.ts`

- Attaches `QcItemNumber` `{ name, value, limit, over }` to checklist items.
- **`over: true` on `technical` check** → item cannot pass (`qc-verdict.ts` `isTechnicalOver`).
- Look/lighting jumps, black/frozen detection (`detect`, `detectLimits`), etc.

### Server validation vs pictures

`qc-verdict.ts` line 7–8: **“The server cannot see the picture”** — it validates evidence shape, sides, numbers consistency, and overall vs answers. It does **not** re-run vision.

---

## 5. FFmpeg usage (verified call sites)

| Operation | Where | Purpose |
|-----------|--------|---------|
| Contact sheet | `qc.ts` + `rules/qc.ts` | 8-frame grid for motion QC |
| Key frame extract | `qc-pictures.ts`, `qc.ts` | First/mid/last stills |
| Frame at index/time | `frameAtArgs`, `lastFrameArgs` | Stills, last-frame continuation |
| Reference resize | `refArgs` | 512px max ref thumbs |
| Side-by-side pairs | `pairArgs` | Scene/film continuity |
| Waveform PNG | `waveformArgs` | Master sound pictures |
| Loudness analysis | `loudness`, `ffmpegCapture` | Measured LUFS/peaks |
| Audio probe | `ffprobeCapture` | Stem readability |

Binaries: `workers/ffmpeg.ts` — `execFile`, `FFMPEG_PATH` / `FFPROBE_PATH` env, no shell.

---

## 6. FaceScorer

### Implementation

**File:** `production/apps/production/src/qc/face.ts` (mirror in `studio/apps/api/src/qc/face.ts`)

| Class | Behavior |
|--------|----------|
| `UnconfiguredFaceScorer` | `id: 'none'`, `configured: false`, always `score → null` |
| `MockFaceScorer` | Hash-based 0.70–0.9999 when `PROVIDERS_MOCK=1` / tests |

`faceScorerFor({ mockAllowed })` — production default is **unconfigured**.

### What it measures (when configured)

- **Input:** take video path/hash + identity reference asset IDs/paths + entity codes.
- **Output:** 0–1 similarity (documented as embedding match against identity references).
- **Gate:** `select_take` blocks with `face_unconfirmed` when score null and identity items not all passed (`mcp/tools/qc.ts` next-message paths, budget `face_threshold`).

### Limits (from code + spec)

- No weights in ZIP; no download path in repo.
- Cannot score without approved embedding dependency.
- Not used for props/locations.
- Mock scorer **does not look at pixels** — tests only.

---

## 7. Result schema and persistence

### Verdict input (`record_qc_verdict`)

- Per item: `item_id`, `result` (`pass`|`fail`|`not_visible`), `evidence` (8–300 chars).
- Overall: `pass` | `small_flaw` | `big_flaw` (mapped from must/side/technical-over fails).

### Storage

- Table `qc_reviews`: full checklist JSON, numbers JSON, answers JSON, summary, `packet_id`, `reviewer`, `op_id` (idempotency).
- Draft answers: `qc_answer_drafts` for large packets (`add_qc_answers`, max 500 per call).
- QC measurements: `qc_scores` on takes/cuts/masters.
- Human escalation: `face_unconfirmed` gate; checkpoint sound items marked `checkable: false` for listening; `record_qc_miss` for post-hoc human-found flaws.

### Error handling

| Case | Behavior |
|------|----------|
| Packet stale | `conflict` — rebuild packet |
| Pictures not ready | `not_ready` — queue job |
| Invalid evidence | `invalid_input` + `problems[]` |
| Measurement failed | Job error; packet surfaces failure, no fake numbers |
| Duplicate `op_id` | Replay prior verdict |

---

## 8. End-to-end flow (take level)

```mermaid
sequenceDiagram
  participant Orch as Orchestrator session
  participant Agent as qc-reviewer agent
  participant MCP as get_qc_packet / record_qc_verdict
  participant Srv as buildPacket
  participant Job as qctools worker
  participant FF as ffmpeg/ffprobe

  Orch->>Agent: project + level + take_id only
  Agent->>MCP: get_qc_packet
  MCP->>Srv: buildPacket
  alt not ready
    Srv->>Job: enqueue qc_take
    Job->>FF: probe, contact sheet, key frames
    Job->>Job: FaceScorer.score (or null)
    MCP-->>Agent: not_ready
  else ready
    Srv-->>MCP: checklist + numbers + picture loaders
    MCP-->>Agent: JSON + image attachments
    Agent->>Agent: multimodal review per item
    Agent-->>Orch: verdict JSON
    Orch->>MCP: record_qc_verdict
    MCP->>Srv: validate + persist qc_reviews
  end
```

---

## 9. Critical questions — answers

| # | Question | Answer |
|---|----------|--------|
| 1 | Separate vision model? | **Host agent LLM (multimodal)** — not a dedicated server-side VL GGUF |
| 2 | Agent runtime or external? | **Plugin agent + MCP** on production server |
| 3 | API / local / CLI? | MCP tools; images via MCP; measurements via **local ffmpeg/ffprobe** |
| 4 | Independent of generation? | **Yes** — separate agent, prompt-free packet |
| 5 | Images vs text-only? | **Direct image inspection** by agent + numeric flags |
| 6 | Original + reference images? | **Yes** — resized references + contact sheet/keyframes (not full originals) |
| 7 | FaceScorer measures? | Video vs identity ref embedding similarity (when configured) |
| 8 | FaceScorer limits? | Unconfigured by default; null blocks selection without human/passed identity |
| 9 | FFmpeg used for? | Probe, sheets, frames, pairs, waveforms, loudness — not semantic pass/fail |
| 10 | Combine semantic + deterministic? | Checklist items carry `number`; agent must fail technical-over; server validates |
| 11 | Paid APIs required? | **Agent inference** (Claude) for semantic; workers free |
| 12 | Reproduce without Qwen3-VL? | **Yes** — v2multi never used Qwen; use **agent path** or another approved multimodal judge |

---

## 10. Key file index (v2multi)

| Path | Function |
|------|----------|
| `plugin/plugins/eros/agents/qc-reviewer.md` | Independent reviewer contract |
| `plugin/plugins/eros/skills/qc-judgement/SKILL.md` | Session workflow, gates |
| `apps/production/src/mcp/tools/qc.ts` | `get_qc_packet`, `record_qc_verdict`, `add_qc_answers`, `record_qc_miss` |
| `apps/production/src/qc/packet.ts` | Packet build, pictures, `packetAnswer` |
| `apps/production/src/rules/qc-checklist.ts` | Fact-driven checklist |
| `apps/production/src/rules/qc-verdict.ts` | Evidence validation, overall consistency |
| `apps/production/src/rules/qc-numbers.ts` | Measured numbers |
| `apps/production/src/workers/qc.ts` | qctools jobs, face score hook |
| `apps/production/src/workers/qc-measure.ts` | Scene detect, look, lighting |
| `apps/production/src/workers/ffmpeg.ts` | ffmpeg/ffprobe wrappers |
| `apps/production/src/qc/face.ts` | FaceScorer interface |
| `packages/prod-shared/src/tools-qc.ts` | Zod schemas |
| `docs/qc-v2.md` | Owner spec |

---

## 11. Implementation risks (for EROS reproduction)

1. **Semantic automation gap:** Faithful v2multi default is **human/agent-driven** verdict recording; batch pipeline must not invent passes without a multimodal judge.
2. **Scope mismatch:** v2multi is **shot/take/scene/film**; EROS has **task-specific still checklists** — packet builder must stay on EROS checklists, not port film checklist literally.
3. **FaceScorer:** Same “unconfigured until approved” posture; do not fabricate scores.
4. **FFmpeg depth:** EROS still pipeline may not need contact sheets yet; adopt when video deliverables exist.
5. **Cost model:** Replacing Qwen with Claude agent shifts cost from local CPU to agent API — still “no Gemini vision in worker” but not zero cost if cloud agent runs.

**Phase 1 complete.** No repository code was modified for this document.