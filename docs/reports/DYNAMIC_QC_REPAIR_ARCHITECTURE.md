# Dynamic QC intelligence and cost-efficient repair (2026-12-16)

## 1. Current QC call graph (production)

```
persist() / persistResponse()
  → buildImageChecklist(checklist-v2 + expression-checklist | reference-view-checklist)
  → createWorkflowVisionReviewer (Gemini when authorized)
      → buildIndependentPacket → buildReviewerPayload (no generation prompt)
  → assessStoredImage → validateIndependentVerdict → qc.json + qc-evaluations/
```

| Workflow | Checklist builder | Vision reviewer | Repair |
| --- | --- | --- | --- |
| Character design | `checklist-v2` | workflow vision | `runCharacterDesign` / repair.ts |
| Reference sheet | `checklist-v2` + `reference-view-checklist` | workflow vision | `generateReferenceViewWithRepair` |
| Expression set | `expression-checklist` (per emotion) | workflow vision + expression spec JSON | `runExpressions` loop |
| Costume / prop / location / keyframe | `checklist-v2` type branch | workflow vision | repair.ts policy |

**Skills (`plugin/eros/skills/*/SKILL.md`)** document operator intent; **server checklists in `src/qc/` are authoritative** for verdicts and repair.

## 2. Root cause — expression false failures

Legacy `expression_set` checklist reused **shot-wide** items (`framing` shot size, `gaze_direction`, generic `mouth_and_brow`) and a single `expression_match` line, so reviewers failed images for **other expressions’ mouth rules** or **wide-shot framing** on close-up portraits.

## 3. Dynamic checklists

- `src/qc/expression-checklist.ts` — shared identity + **only** `expression_emotion`, `expression_brows`, `expression_eyes`, `expression_mouth`, `expression_framing`, optional `expression_gaze`.
- Expression bible fields: `mouthAcceptableVariants`, `framing`, `gazeRequired` on `expressionDefinitionSchema`.
- Non-checkable / not-applicable items stay off the semantic reviewer list via `semanticItems()`.

## 4. Repair prompts

- `src/qc/repair-prompt.ts` — `buildTargetedRepairPrompt()` from actionable failures + passed-item preservation + expression `mustNotChange`.
- `src/qc/failure-classification.ts` — blocks repair on non-applicable, uncertainty, missing source.
- Wired in `generateReferenceViewWithRepair` and `runExpressions` via `correctionFromReport(..., context)`.

## 5. Attempt policy

`STILL_IMAGE_REPAIR_POLICY.maxAttempts = 3` (initial + up to **two** targeted regenerations). `targetedRegenOnly: true` skips identical prompt retry.

## 6. G1-only human gate

`project.lookDevApprovalGate: "g1_only"` (Last Letter fixture): downstream gates use **QC pass**, not per-image Studio approval. **G1** remains the single human Look & Voice lock (`recordStudioG1IfReady`).

## 7. Re-evaluation

**Dry checklist remap (no Gemini):**

```bash
EROS_OUTPUT_ROOT=outputs npx tsx scripts/reevaluate-expression-qc.ts
```

Writes `outputs/<project>/expression-qc-reeval/`; does **not** modify `qc.json`.

**Controlled live vision re-QC (Gemini, ledger-backed):**

```bash
# Preflight only
EROS_OUTPUT_ROOT=outputs npx tsx scripts/live-expression-vision-reeval.ts

# After explicit operator authorization (separate from repair/generation grants)
EROS_OUTPUT_ROOT=outputs EROS_AUTHORIZE_VISION_QC_BATCH="AUTHORIZE PAID VISION QC" \
  npx tsx scripts/live-expression-vision-reeval.ts --execute
```

Writes `expression-vision-reeval/<batchId>/` with new reports and `providerCallId`; preserves historical `qc.json` and `qc-evaluations/`. See [LAST_LETTER_EXPRESSION_VISION_QC_PREFLIGHT.md](./LAST_LETTER_EXPRESSION_VISION_QC_PREFLIGHT.md).

### Last Letter live batch (2026-12-16)

Authorized vision re-QC of 10 stored expressions: **7 pass / 3 fail** under the dynamic checklist. Seven prior **legacy `framing` false positives** cleared. One **genuine** fail (Kavya sad — `expression_eyes` / teardrop vs spec). Two fails are **validator uncertainty** (`mark_side` evidence contract; ledger `needs_reconcile`) — Kavya happy **mouth** was not re-scored. Full tables: [LAST_LETTER_EXPRESSION_VISION_QC_BATCH_RESULTS.md](./LAST_LETTER_EXPRESSION_VISION_QC_BATCH_RESULTS.md). Batch `evq_2026-12-16T10-23-24-158Z_3a79de19`, ~**$0.48** vision spend.

### `mark_side` evidence — per-item validation (2026-12-16)

**Before:** `mapCheck` rejected the **whole** Gemini payload when `mark_side` evidence failed `markSideEvidenceAcceptable`, cascading `executionFailedAnswers` across unrelated checklist items.

**After:**

| Component | Behavior |
| --- | --- |
| `mark-evidence.ts` | `markSideUncertifiedEvidence()`; broader `SCREEN_SIDE` (image-left/right, cheek in frame). |
| `gemini-reviewer.ts` | Invalid `mark_side` → **isolated** `not_visible` row; other checks still parsed. |
| `workflow-vision-reviewer.ts` | `markSideInstruction` from character `marks[]` (cheek scar / under-eye mole, not eyebrow-only). |

Requirements unchanged: pass still needs valid screen + own-side evidence; bad wording becomes **uncertified** `mark_side` only.

**Subset re-QC:** `live-expression-vision-reeval.ts --assets <csv>` for follow-up calls without re-running the full deck.

**Studio UI:** `/the-last-letter/expression-qc` — dedicated expression vision QC page (`src/review/expression-qc-page.ts`, `no-store`).

**Promotion (planned):** `QcPromotionRecord.source.kind` includes `expression_vision_reeval` with `reevalId` + `assetSha256`; use `promoteAuthoritativeQc` without overwriting `qc.json` (see batch results doc § Phase 5).

## 8. Tests

- `tests/unit/dynamic-qc-intelligence.test.ts` — expression checklist scope, mouth variants, repair prompt, attempt cap.
- Updated repair-ladder integration for targeted-only repairs.

## 9. Limitations

- Seeded-flaw calibration against live vision still requires authorized vision QC; mock tests prove checklist/repair logic only.
- Character design selection still uses Studio approve for the chosen concept (unchanged).