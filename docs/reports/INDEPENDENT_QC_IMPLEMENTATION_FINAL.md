# Independent QC architecture — implementation verification (Phase 9)

**Date:** 2026-12-17

---

## 1. Architecture after implementation

```
Workflow persist / re-eval script
  ├─ probeStillImage / probeMediaFile (ffprobe for non-stills)
  ├─ CPU technical QC (existing measureImage path)
  ├─ createWorkflowIndependentReviewer → collectSemanticAnswers → runMtmdReview (Qwen3-VL-8B CPU, llama-mtmd-cli)
  ├─ faceScorerFor (UnconfiguredFaceScorer unless test mock)
  ├─ assessStoredImage (checklist merge + validateIndependentVerdict)
  └─ cache: readCachedQcEvaluation / writeQcProvenance (optional skip duplicate eval)

Default CLI: independent reviewer (no Gemini).
Paid Gemini: EROS_VISION_QC=gemini + EROS_ALLOW_PAID_VISION_QC=true + --live --confirm-paid + API key.
```

Expression `v2_simple` checklist unchanged (character_identity + requested_expression_present only).

---

## 2. Reviewer model

| Property | Value |
|----------|--------|
| Model | **Qwen3-VL-8B** (repo `models/qwen3-vl-8b/`) |
| Runtime | **Local CPU** via `llama-mtmd-cli` |
| Config ID | `INDEPENDENT_REVIEWER_CONFIG_ID` → `local_cpu_qwen3vl:…` |
| Paid fallback | **Disabled by default**; no auto-fallback on local failure |

(User brief mentioned Qwen2.5-VL-7B; this repo already ships and uses Qwen3-VL-8B — no extra download.)

---

## 3. FFmpeg / media probe

- **Host:** `/usr/bin/ffmpeg`, `/usr/bin/ffprobe` present.
- **Code:** `src/qc/media-probe.ts` — stills via image decode; video/other via ffprobe when used.
- **No FFmpeg usage inside image-generation pipeline** (by design).

---

## 4. FaceScorer

- **Implementation:** `src/qc/face-scorer.ts` — `UnconfiguredFaceScorer` (production), `MockFaceScorer` (tests).
- **Status:** No embedding backend configured; QC continues without face scores; applicability gated by `faceComparisonApplicable`.

---

## 5. Paid API calls during implementation / tests / re-QC

**0** (286 unit/integration tests mock semantic path or use fixtures; re-eval batch `paidApiCalls: 0`).

---

## 6. Tests

`npm test` → **286/286 pass** (includes `tests/unit/independent-qc-architecture.test.ts`, mark-side sanitization, paid-isolation config).

---

## 7. Re-QC batch

See `docs/reports/INDEPENDENT_QC_REEVALUATION_RESULTS.md` — dry-run 25 TLL + 11 First Light Demo assets; **1** TLL asset evaluated live on CPU.

---

## 8. Files created / modified (this task)

| Area | Files |
|------|--------|
| Independent reviewer | `src/qc/workflow-independent-reviewer.ts` |
| Semantic CPU path | `src/qc/semantic-reviewer.ts` (mark-side sanitization) |
| Face / media / cache | `src/qc/face-scorer.ts`, `media-probe.ts`, `qc-evaluation-cache.ts` |
| Config / CLI | `src/config.ts`, `src/cli/main.ts` |
| Workflow | `src/workflows/run.ts`, `src/qc/enforce.ts`, `src/schemas.ts` |
| Re-eval | `scripts/independent-qc-reeval.ts` |
| Tests | `tests/unit/independent-qc-architecture.test.ts`, `semantic-reviewer.test.ts` |
| Docs | `INDEPENDENT_QC_COST_ARCHITECTURE_AUDIT.md`, `INDEPENDENT_QC_REEVALUATION_RESULTS.md`, this file |

---

## 9. Preserved artifacts

- Historical `qc.json` / evaluation records not rewritten by re-eval (batch is separate tree).
- G1 approval rules and gates not modified in this task.
- Generated images, hashes, lineage, cost ledger unchanged by re-eval.

---

## 10. Remaining limitations

- Full TLL re-QC batch (25 assets) not finished — CPU time (~2 min/asset).
- Face identity similarity not available until FaceScorer is configured.
- Studio read-only loads should not invoke QC (existing behavior; not re-audited in this session).

---

## 11. Phase 1 audit

Primary inspection report: `docs/reports/INDEPENDENT_QC_COST_ARCHITECTURE_AUDIT.md`.