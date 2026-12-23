# v2multi QC vs EROS — gap analysis matrix

**Date:** 2026-12-17  
**Reference:** `V2MULTI_QC_LINE_BY_LINE_SOURCE_AUDIT.md` (SRC-inspected v2multi code)  
**EROS:** Current `src/qc/`, `src/mcp/`, `src/qc/claude-code/`

### Classification key

- **Exact** — Same behavior and shape  
- **Equivalent** — Different implementation, same QC intent  
- **Partial** — Implemented but incomplete vs reference  
- **Missing** — Not present  
- **Intentional** — Deliberate product/scoping difference  
- **N/A** — v2multi feature not applicable to EROS still-image QC  

---

## Comparison matrix

| QC capability | v2multi implementation | EROS implementation | Gap | Required action |
|---------------|------------------------|----------------------|-----|-----------------|
| Independent qc-reviewer agent | `plugin/.../qc-reviewer.md`; no gen prompt | `plugin/eros/agents/qc-reviewer.md`; MCP-only evidence | **Equivalent** | Keep; Opus model is **Intentional** |
| Reviewer model | `fable` (SRC) | `claude-opus-5-5` + init assert | **Intentional** | Document only |
| Claude Code child session | `e2e/child-session.ts` profile | `session-profile.ts` + `run-opus-image-qc.ts` | **Equivalent** | **LIVE** verify when CLI available |
| Authentication | `E2E_ANTHROPIC_API_KEY` + `--bare` or `login` | `EROS_*` mirror in `auth.ts` | **Equivalent** | **TEST** only until LIVE |
| MCP `get_qc_packet` | DB/ffmpeg packet, levels frame–film | `image_asset`, base64 pictures | **Equivalent** (still) | **N/A** video levels |
| MCP `add_qc_answers` | `qc_answer_drafts` table | In-memory per MCP session map | **Partial** | Acceptable for pilot; optional DB/file drafts later |
| MCP `record_qc_verdict` | Full checklist + overall big/small flaw | Semantic answers; server merges technical; pass/fail/fix | **Equivalent** + **Intentional** verdict vocabulary |
| MCP `record_qc_miss` | DB + review linkage + gates | `qc-misses.jsonl` + simplified fields | **Partial** | No review_id gate parity yet for stills |
| QC packet construction | `qc/packet.ts` | `get-qc-packet-for-asset.ts` | **Equivalent** | None |
| Target image delivery | Pictures in packet (paths/thumbs) | `pictures[].data_base64` | **Equivalent** | **LIVE** size/latency check |
| Reference image delivery | Reference thumbs in packet | Same in EROS packet | **Equivalent** | None |
| World Bible / facts | In packet from project DB | Project fixture + bible slice in packet | **Equivalent** | None |
| Exclude generation prompt | Yes (SRC) | `saw_generation_prompt: false`; packet omits for MCP | **Exact** | None |
| Task checklists | Video/film item sets | Seven EROS families + `v2_simple` | **Intentional** | Do not merge families |
| Verdict validation | `rules/qc-verdict.ts` | `independent.ts` + `enforce.ts` | **Equivalent** | Evidence limits aligned |
| `not_visible` vs `not_applicable` | `not_visible`; some items not checkable | Same distinction; `not_applicable` where checklist marks non-checkable | **Equivalent** | None |
| `needs_person` | `face_unconfirmed` / human gates | Workflow state, not verdict | **Intentional** | Preserve |
| Deterministic QC | workers + numbers | probes + `technical-v2` | **Equivalent** (stills) | **N/A** ffmpeg scene QC |
| Semantic QC | Fable agent | Claude Opus via Claude Code | **Intentional** | No Gemini/Qwen reviewer |
| FaceScorer | `UnconfiguredFaceScorer` default | Same | **Exact** | Document activation requirements |
| Persistence | `qc_reviews` Postgres | Append-only submissions + optional `qc.json` | **Equivalent** | Never overwrite history |
| op_id idempotent replay | Hash / UUID replay | Partial dedup on submissions | **Partial** | Optional op_id for still MCP |
| QC levels | frame, take, scene, film | `image_asset` only | **N/A** | Document scope |
| Video gates (select_take, CP3/4) | In `record_qc_verdict` | Not in EROS | **N/A** | None |
| Cost tracking | `stream-json` `total_cost_usd` | `stream-outcome.ts` + pilot cap | **Equivalent** | **LIVE** verify |
| Budget enforcement | Production budget tools | $2 pilot cap in runner | **Partial** | Production budget TBD |
| Duplicate-review protection | DB uniqueness + locks | Packet/sha checks | **Equivalent** | **TEST** |
| E2E stream correction loop | `stream-log.ts` | Not ported full loop | **Partial** | Optional harness port |
| Human `/eros:qc` command | `commands/qc.md` | CLI `claude-opus-qc-pilot.ts` + studio API | **Equivalent** entry points |
| defer_to_agent default | N/A (production always reviews) | Default; no auto Opus | **Intentional** | Preserve gates |
| Integration new images | After take/frame save | `workflows/run.ts` assess path | **Equivalent** | **TEST** |
| Integration existing images | get_qc_packet any time | Same via MCP/assess | **Equivalent** | None |
| QC reporting API | `routes/prod-qc.ts` | Studio `/api/semantic-qc/*` | **Partial** | Expand read API if needed |

---

## Summary counts

| Class | Count (approx.) |
|-------|------------------|
| Exact / Equivalent | 22 |
| Intentional | 6 |
| N/A | 3 |
| Partial | 6 |
| Missing | 0 critical for still-image Opus pilot |

---

## Priority implementation backlog (from gaps)

1. **LIVE verification** — Claude CLI + auth (`BLOCKED`).  
2. **`record_qc_miss` depth** — Tie to `submission_id` / last passing review before recording miss (**Partial**).  
3. **`add_qc_answers` durability** — Session map is enough for ≤500 items; persist drafts only if packets grow (**Partial**).  
4. **`op_id` replay** — Port v2multi replay semantics for flaky networks (**Partial**, optional).  
5. **E2E correction monitor** — Port refusal-retry policy from `stream-log.ts` if live pilots show stale-packet loops (**Partial**, optional).

---

## Verification status (this report)

| Layer | Status |
|-------|--------|
| Source comparison | **SRC** + **EROS** code read |
| Automated tests | **TEST** — 303/303 pass |
| Live Claude Opus | **BLOCKED** |