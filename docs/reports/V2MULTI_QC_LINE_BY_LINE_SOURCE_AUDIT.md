# v2multi QC — line-by-line source audit (reference truth)

**Project:** EROS `/devwork/harsha/super_agent`  
**Reference root:** `.reference/v2multi/superagent-v2multi-main/production/`  
**Audit date:** 2026-12-17  
**Scope:** QC-only (independent reviewer, MCP, packets, validation, persistence, workers, E2E child session, cost).  
**Method:** Direct reads of production TypeScript, plugin agents/commands, `prod-shared` schemas, and E2E harness sources. Prior markdown reports were not used as substitutes for code.

---

## Verification legend

| Label | Meaning |
|-------|---------|
| **SRC** | Behavior taken from inspected v2multi source |
| **EROS** | Corresponding EROS path inspected |
| **TEST** | Covered by automated tests in EROS (may use mocks) |
| **DRY** | Dry-run / harness without billable Claude |
| **LIVE** | Real Claude Code + Opus session on this host |
| **BLOCKED** | Not run; prerequisite missing |

**LIVE Opus on this host (2026-12-17):** **BLOCKED** — `claude` CLI not on `PATH`; no `EROS_ANTHROPIC_API_KEY` / `ANTHROPIC_API_KEY`.

---

## 1. QC source-file inventory (v2multi)

### 1.1 MCP and API surface

| File | Role |
|------|------|
| `apps/production/src/mcp/tools/qc.ts` | Registers four MCP QC tools; packet build; verdict persistence; drafts; misses |
| `packages/prod-shared/src/tools-qc.ts` | Zod input/output for `get_qc_packet`, `record_qc_verdict`, `add_qc_answers`, `record_qc_miss` |
| `apps/production/src/routes/prod-qc.ts` | HTTP QC results read API (dashboard) |

### 1.2 Rules and validation

| File | Role |
|------|------|
| `apps/production/src/rules/qc-verdict.ts` | `answerProblems`, `reviewProblems`, evidence 8–300, side/identity/number-over rules |
| `apps/production/src/rules/qc-checklist.ts` | Checklist construction from project facts |
| `apps/production/src/rules/qc-numbers.ts` | Measured numbers bound to checklist items |
| `apps/production/src/rules/qc-pictures.ts` | Picture roles and labels |
| `apps/production/src/rules/qc-results.ts` | Aggregated QC results for status |
| `apps/production/src/rules/qc.ts` | QC orchestration helpers |
| `apps/production/src/rules/sound-qc.ts` | Sound checkpoint items (film/scene) |

### 1.3 Packet, review persistence, face

| File | Role |
|------|------|
| `apps/production/src/qc/packet.ts` | `shotPacket`, `scenePacket`, `filmPacket`; `packet_id`; reference thumbs ≤512px; ffmpeg job deps |
| `apps/production/src/qc/review.ts` | `qc_reviews` row shape, summaries |
| `apps/production/src/qc/current.ts` | Current review lookup per target |
| `apps/production/src/qc/misses.ts` | Miss rate aggregation |
| `apps/production/src/qc/face.ts` | `UnconfiguredFaceScorer` / `MockFaceScorer`; no silent pass |

### 1.4 Workers (deterministic / media)

| File | Role |
|------|------|
| `apps/production/src/workers/qc.ts` | QC job orchestration (packet prerequisites, face score job) |
| `apps/production/src/workers/qc-measure.ts` | ffprobe/ffmpeg measurements |

### 1.5 Plugin (reviewer agent and command)

| File | Role |
|------|------|
| `plugin/plugins/eros/agents/qc-reviewer.md` | Independent reviewer instructions; **`model: fable`**; MCP `get_qc_packet` in frontmatter |
| `plugin/plugins/eros/commands/qc.md` | `/eros:qc` delegates to agent; allowed MCP tools include verdict + draft tools |
| Skills under `plugin/plugins/eros/skills/qc-judgement/` | Judgement rubric (referenced by agent) |

### 1.6 E2E Claude Code harness

| File | Role |
|------|------|
| `apps/production/scripts/e2e/child-session.ts` | Session profile: staged plugin, `--restricted`, MCP config, auth modes, `--bare` + API key vs login |
| `apps/production/scripts/e2e/stream-log.ts` | Parse `stream-json`; `total_cost_usd`; correctable MCP refusals (`add_qc_answers`, `record_qc_verdict`) |

### 1.7 Database

| File | Role |
|------|------|
| `apps/production/src/db/migrations-qc-fixes.ts` | `qc_reviews`, `qc_answer_drafts`, `qc_misses`, `own_id` |

### 1.8 Tests (behavioral contracts)

| Area | Examples |
|------|----------|
| Unit | `test/unit/qc-verdict.test.ts`, `e2e-stream-log.test.ts` |
| Integration | `test/integration/review.test.ts` (verdict + drafts + misses), `qc-results.test.ts` |
| Contract | `test/contract/mcp.test.ts` |

---

## 2. File-by-file analysis (core paths)

### 2.1 `mcp/tools/qc.ts` (lines 1–37, 45–94, 230+, 523+)

**Responsibility (SRC):** Single registration point for QC MCP tools and the write path into Postgres.

**Important symbols:**

- `QC_TOOLS` — `get_qc_packet`, `add_qc_answers`, `record_qc_verdict`, `record_qc_miss`.
- `buildPacket()` — dispatches `frame|take|scene|film` to `shotPacket` / `scenePacket` / `filmPacket`.
- `draftsOf()` — reads `qc_answer_drafts` for incremental answers.
- `opOf()` — idempotent verdict/miss recording via `op_id` or content hash.
- `record_qc_verdict` handler — merges drafts + call answers; `answerProblems` + `reviewProblems`; transactional insert into `qc_reviews`; gates for take/scene/film workflows.
- `record_qc_miss` — human-reported flaw that passed QC; ties to `review_id`; refuses if QC failed that item.

**Inputs/outputs:** Zod-validated tool args (`@eros/prod-shared`); outputs include `review_id`, `failed[]`, `not_visible`, `drafted`, `replayed`, workflow `next` strings.

**Dependencies:** `qc/packet`, `rules/qc-verdict`, `qc/review`, checkpoints, production locks.

**Error handling:** `ToolRefusal` codes (`invalid_input`, `conflict`, `not_ready`, …); no silent acceptance of partial answers for final verdict.

**EROS counterpart:** `src/mcp/eros-qc-mcp.ts` — level fixed to `image_asset`; file-store not DB; same four tool names as of this audit.

---

### 2.2 `rules/qc-verdict.ts`

**Responsibility (SRC):** Validates each answer and overall verdict against checklist semantics.

**Key behavior (SRC):**

- Evidence length **8–300** (`EVIDENCE` constant).
- Side answers must name screen-left/right and facing; identity `not_visible` must explain occlusion.
- Technical items with measured number `over: true` → must **fail** (cannot pass).
- Non-technical items with `over: true` may pass only with evidence ≥40 chars explaining why.
- `answerProblems()` — per-chunk validation (used by `add_qc_answers`).
- `reviewProblems()` — full packet + overall (`pass` | `big_flaw` | `small_flaw`).

**EROS:** `src/qc/independent.ts` — `validateIndependentVerdict()` mirrors evidence and side rules; exports `QC_EVIDENCE_LIMITS` aligned to v2multi. Overall vocabulary differs: EROS uses `pass` | `fail` | `fix` plus workflow `needs_person` (documented adaptation).

---

### 2.3 `qc/packet.ts`

**Responsibility (SRC):** Builds `packet_id` from checklist + target inputs; attaches **pictures** (references first, then target frames); never includes generation prompt in reviewer-facing payload.

**Reference images (SRC):** Thumbnails capped (~512px) via ffmpeg jobs; `not_ready` refusal while jobs run.

**EROS:** `src/qc/get-qc-packet-for-asset.ts` — still PNG/JPEG bytes inlined for MCP as base64; `saw_generation_prompt: false` on MCP payload; deterministic technical block from `technical-v2.ts` / probes.

---

### 2.4 `qc/face.ts`

**Responsibility (SRC):** `UnconfiguredFaceScorer` returns `null`; production must not silently pass identity on score alone.

**EROS:** `src/qc/face-scorer.ts` — same pattern (**SRC** parity). **LIVE** DeepFace: not activated in either stack without owner approval.

---

### 2.5 `workers/qc.ts` / `qc-measure.ts`

**Responsibility (SRC):** Background measurement jobs feeding packet `numbers`; face score job when scorer configured.

**EROS:** Deterministic still pipeline (`enforce.ts`, `measureImage`, probes) runs synchronously on assess path — **functionally equivalent** for stills; **N/A** for v2multi video frame/take/scene/film levels in EROS image QC.

---

### 2.6 `plugin/.../qc-reviewer.md`

**Responsibility (SRC):** Agent must call `get_qc_packet` once; answer every `checkable: true` item; ignore creative prompt in user message; output JSON for `record_qc_verdict`.

**Model (SRC):** `model: fable` in v2multi.

**EROS:** `plugin/eros/agents/qc-reviewer.md` — **`model: claude-opus-5-5`** (intentional per product requirement); tools list all four MCP tools on `eros_qc` server.

---

### 2.7 `scripts/e2e/child-session.ts`

**Responsibility (SRC):** Spawns Claude Code with:

- Staged plugin copy (QC agent only for QC runs).
- `--restricted`, `--setting-sources ""`, harness settings (hooks off).
- `--strict-mcp-config` + single Eros MCP server.
- **Auth:** `authMode()` — default `api-key` requires `E2E_ANTHROPIC_API_KEY` (≥20 chars) and uses **`--bare`**; `E2E_CLAUDE_AUTH=login` omits `--bare` (subscription sign-in).
- Allowlisted child env (not full parent copy).
- `stream-json` for cost (`total_cost_usd` parsed in `stream-log.ts`).

**EROS:** `src/qc/claude-code/auth.ts`, `session-profile.ts`, `run-opus-image-qc.ts` — mirrors auth modes with `EROS_*` prefixes; ephemeral HTTP MCP instead of production plugin MCP URL; **TEST** unit tests on auth and Opus model assertion.

---

## 3. End-to-end QC execution flow (v2multi, SRC)

```mermaid
sequenceDiagram
  participant Cmd as /eros:qc command
  participant CC as Claude Code child
  participant Agent as qc-reviewer agent
  participant MCP as MCP qc tools
  participant Pkt as buildPacket / shotPacket
  participant Val as qc-verdict rules
  participant DB as qc_reviews + drafts

  Cmd->>CC: Agent task JSON {project, level, target}
  CC->>Agent: Run qc-reviewer
  Agent->>MCP: get_qc_packet
  MCP->>Pkt: buildPacket (wait jobs if needed)
  Pkt-->>MCP: packet_id, checklist, numbers, pictures
  MCP-->>Agent: packet (no gen prompt)
  Agent->>Agent: Inspect pictures + numbers
  opt Large checklist
    Agent->>MCP: add_qc_answers (parts)
    MCP->>DB: qc_answer_drafts
  end
  Agent->>MCP: record_qc_verdict (all items + overall)
  MCP->>Val: answerProblems + reviewProblems
  MCP->>DB: merge drafts, insert review, gates
  MCP-->>Agent: review_id, failed, next
```

### EROS still-image flow (EROS, **TEST** / **DRY**)

```mermaid
sequenceDiagram
  participant WF as workflow / CLI / studio API
  participant Run as run-opus-image-qc
  participant MCP as ephemeral eros_qc HTTP
  participant Pkt as getQcPacketForAsset
  participant Val as validateIndependentVerdict + assessStoredImage
  participant FS as qc-verdict-submissions / qc.json

  WF->>Run: authorized claude_code_opus
  Run->>MCP: start ephemeral server + token
  Run->>Run: spawn Claude Code + staged qc-reviewer
  Run->>MCP: get_qc_packet (via agent)
  MCP->>Pkt: build packet + base64 pictures
  Pkt-->>MCP: packet_id, checklist, technical
  Run->>MCP: record_qc_verdict (semantic answers only)
  MCP->>Val: merge drafts; server fills technical answers
  Val->>FS: append submission; optional persistAssetQc
```

---

## 4. Authentication and model selection

| Step | v2multi (SRC) | EROS (EROS) |
|------|----------------|-------------|
| API key path | `E2E_ANTHROPIC_API_KEY`, `--bare`, isolated config dir | `EROS_ANTHROPIC_API_KEY`, same pattern in `auth.ts` |
| Login path | `E2E_CLAUDE_AUTH=login`, no `--bare` | `EROS_CLAUDE_AUTH=login` |
| Reviewer model | Agent frontmatter `fable` | **`claude-opus-5-5`** + `assertOpusResolvedModel()` |
| Env allowlist | Child env whitelist in `child-session.ts` | `ENV_ALLOW` in `auth.ts` |

**LIVE:** **BLOCKED** on audit host for both API key and CLI.

---

## 5. Deterministic vs semantic responsibilities

| Concern | v2multi | EROS |
|---------|---------|------|
| FFmpeg / ffprobe numbers | Workers → packet `numbers` | `technical-v2`, image probe on assess |
| Technical checklist items | Reviewer must fail if number `over` | Server injects technical answers; reviewer does not re-judge (**intentional**) |
| Semantic items | Reviewer via MCP | Same via Opus agent |
| Face score | Worker + `face.ts` | `face-scorer.ts` unconfigured |
| Sound / film gates | Checkpoint 3/4 | **N/A** still-only QC |

---

## 6. Cost and usage (SRC)

- Parsed from Claude `stream-json` result events: `total_cost_usd`, token fields (`stream-log.ts`).
- EROS: `src/qc/claude-code/stream-outcome.ts` (**TEST**); `run-opus-image-qc.ts` enforces pilot budget cap when configured.

**LIVE** cost verification: **BLOCKED**.

---

## 7. Persistence and audit trail

**v2multi (SRC):** `qc_reviews` rows; drafts table; miss table; audit logs; idempotent `op_id`.

**EROS:** Append-only `qc-verdict-submissions/*.json`; optional `persistAssetQc` does not overwrite historical G1/generation/cost; `qc-misses.jsonl` via `recordQcMiss` / MCP `record_qc_miss` (**TEST** miss write).

---

## 8. Retry and interruption

**v2multi (SRC):** E2E monitor stops on policy violations; correctable MCP refusals for stale packet / invalid answers (`stream-log.ts`).

**EROS:** `QcVerdictRefusal` returned as MCP error JSON; child session failure surfaces in `run-opus-image-qc` outcome; duplicate submission protection via packet + asset checks in `record-independent-verdict.ts` (**TEST** partial).

---

## 9. Integration with generation

**v2multi:** QC after frames/takes/scenes; video gates require current QC review.

**EROS:** `workflows/run.ts` — deterministic QC on save; semantic Opus only when mode `claude_code_opus` authorized; default `defer_to_agent` does not spawn Opus (**TEST** `v2multi-defer-qc.test.ts`).

---

## 10. Human review boundaries

**v2multi:** `face_unconfirmed`, checkpoint listening, `record_qc_miss` for human-found flaws.

**EROS:** `needs_person` workflow state; studio approval; MCP `record_qc_miss` for post-pass human findings (simplified schema for `image_asset`).

---

## 11. Audit completion statement

- **SRC:** All files listed in §1 were located and core handlers in §2 were read in full or in the cited line ranges during this audit pass.
- **EROS:** QC tree under `src/qc/`, `src/mcp/`, `src/qc/claude-code/`, `plugin/eros/agents/qc-reviewer.md` cross-checked.
- **TEST:** EROS `303` unit tests passing (2026-12-17), including MCP, auth, Opus model, defer mode.
- **LIVE Opus:** **BLOCKED** — see legend.