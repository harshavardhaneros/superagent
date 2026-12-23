# v2multi-style deferred QC — implementation report

**Date:** 2026-12-17  
**Default semantic path:** `defer_to_agent`  
**Paid API calls during implementation/tests/dry-run:** **0**  
**Test suite:** **292/292 pass**

---

## 1. Code paths changed

| Area | Files |
|------|--------|
| Semantic mode resolution | `src/qc/semantic-reviewer-config.ts` |
| Packet API | `src/qc/get-qc-packet-for-asset.ts` |
| Verdict recording | `src/qc/record-independent-verdict.ts` |
| Deferred aggregation | `src/qc/enforce.ts`, `src/qc/observation-state.ts` |
| Schema | `src/schemas.ts` (`pending_reviewer` tool) |
| CLI defaults | `src/cli/main.ts` |
| Workflow persist | `src/workflows/run.ts` |
| Provenance | `src/qc/qc-evaluation-cache.ts` |
| Re-QC script | `scripts/independent-qc-reeval.ts` |
| Tests | `tests/unit/v2multi-defer-qc.test.ts`, integration/unit expectation updates |

**Preserved:** Qwen3-VL via `EROS_SEMANTIC_REVIEWER=local_qwen`, paid Gemini via `paid_agent` + authorization. Historical files not rewritten.

---

## 2. Packet structure (`getQcPacketForAsset`)

Returns:

- Task metadata (`taskType`, `checklistVersion`)
- `buildIndependentPacket` checklist + technical measurements
- **Image bytes** (references first, target last) with `role`, `label`, `assetId`, `sha256`
- World Bible summary (`characterCard`, shot/location codes)
- `probeStillImage` / `measureImage` provenance
- **Excludes** generation `prompt.txt` (validated absent)

Usable by agent, human, or optional Qwen (same bytes).

---

## 3. Verdict recording (`recordIndependentQcVerdict`)

- Validates `packetId`, `sha256`, `checklistVersion`
- Merges answers through `assessStoredImage` + `validateIndependentVerdict`
- Archives submission under `qc-verdict-submissions/<id>.json`
- Updates current QC via `writeIndependentQc` only on successful validation
- Throws `QcVerdictRefusal` on stale/invalid input
- **No new unauthenticated HTTP endpoint** — call from CLI/tests/internal tooling with same reviewer identity rules as `recordReviewDecision`

---

## 4. Semantic execution modes

| Mode | Env | Behavior |
|------|-----|----------|
| **`defer_to_agent`** | default / unknown | Technical QC only; semantic items `pending_reviewer`; `workflowState: needs_person`; **no model calls** |
| **`local_qwen`** | `EROS_SEMANTIC_REVIEWER=local_qwen` | Existing `createWorkflowIndependentReviewer` |
| **`paid_agent`** | `paid_agent` + `EROS_ALLOW_PAID_VISION_QC` + live `--confirm-paid` + API key | `createWorkflowVisionReviewer`; otherwise falls back to defer |

---

## 5. Deterministic QC

Unchanged: `measureImage`, `technical-v2`, `probeStillImage` / ffprobe helper. Technical answers cannot be overridden by semantic passes; semantic pending cannot yield production pass (`qcQualifies` / G1 gates).

---

## 6. FaceScorer

`UnconfiguredFaceScorer` only. No weights downloaded. Interface documented in `src/qc/face-scorer.ts` (future backend must implement `FaceScorer.score` → `FaceScoreResult`).

---

## 7. Task-specific checklists

Unchanged builders and versions. Expression `v2_simple` remains two semantic items only.

---

## 8. Re-QC dry run

See `V2MULTI_STYLE_QC_DRY_RUN.md` — 25 TLL assets, all `pending_agent`, zero cache reuse for defer config.

---

## 9. Acceptance criteria evidence

| Criterion | Evidence |
|-----------|----------|
| Default defer, no auto semantic models | `resolveSemanticReviewerMode` + CLI `depsFor`; tests `v2multi-defer-qc.test.ts` |
| Qwen optional | `EROS_SEMANTIC_REVIEWER=local_qwen` |
| Paid disabled by default | `paid_agent` falls back without authorization |
| Pending blocks pass / G1 | `qcQualifies`, `workflowState: needs_person`, `verdict: fail` when semantic pending |
| Historical records preserved | Re-eval dry-run only; no overwrite of prior `qc.json` in dry-run |
| No paid calls | Dry-run `paidApiCalls: 0`; no Gemini in default persist |
| Tests | 292/292 pass |

---

## 10. Limitations

- Studio UI does not yet expose `recordIndependentQcVerdict` (programmatic/CLI).
- Full batch `--execute` pending packets not run in this task.
- v2multi FFmpeg worker parity deferred until video deliverables exist.