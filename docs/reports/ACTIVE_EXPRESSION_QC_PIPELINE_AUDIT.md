# Active Expression QC Pipeline Audit

**Repository:** `/devwork/harsha/super_agent`  
**Audit date:** 2026-12-16  
**Active expression semantic checklist version:** `v2_simple` (`EXPRESSION_QC_CHECKLIST_VERSION` in `src/qc/expression-checklist.ts`)  
**Legacy batch on disk:** `v1_detailed` (vision re-eval batch `evq_2026-12-16T10-23-24-158Z_3a79de19`)

---

## 1. Active execution flow

```mermaid
flowchart TD
  A[expressions workflow run.ts] --> B[generateOnce image]
  B --> C[persistResponse]
  C --> D[buildImageChecklist checklist-v2]
  D --> E[buildExpressionImageChecklist v2_simple]
  C --> F[createWorkflowVisionReviewer optional paid]
  F --> G[buildIndependentPacket + prepareVisionRequest]
  G --> H[executeVisionPaidCall / executeVisionReview gemini-reviewer]
  C --> I[assessStoredImage enforce.ts]
  I --> J[technicalChecks technical-v2 + CPU measureImage]
  I --> K[merge semantic answers]
  K --> L[validateIndependentVerdict independent.ts]
  L --> M[writeIndependentQc qc.json + evaluation]
  M --> N{verdict pass?}
  N -->|no| O[actionableRepairFailures failure-classification]
  O --> P[buildTargetedRepairPrompt repair-prompt]
  P --> Q[controlledRepairStep max 3 attempts repair-policy]
  N -->|yes| R[accept no further gen]
```

**Display-only re-eval (no workflow mutation):** `scripts/live-expression-vision-reeval.ts` → writes under `outputs/<project>/expression-vision-reeval/<batch>/` → dashboard `GET /the-last-letter/expression-qc` reads `latest-batch.json` via `expression-qc-dashboard-data.ts`. Authoritative `assets/*/qc.json` is **not** overwritten by the dashboard path.

**Runtime wiring:** `src/cli/main.ts` registers `createWorkflowVisionReviewer` on `WorkflowDeps.semanticReviewer` when API key + authorization are present; local `review` server runs with `live: false` (no vision spend).

---

## 2. Source file paths (active)

| Role | Path |
|------|------|
| Expression workflow | `src/workflows/run.ts` (`runExpressions`, `persistResponse` ~L164–216) |
| Checklist entry | `src/qc/checklist-v2.ts` → `buildExpressionImageChecklist` for `expression_set` |
| Expression semantic checklist | `src/qc/expression-checklist.ts` |
| Technical CPU QC | `src/qc/technical-v2.ts`, `src/qc/review.ts` (`measureImage`) |
| Vision reviewer factory | `src/qc/workflow-vision-reviewer.ts` |
| Gemini request/response | `src/qc/gemini-reviewer.ts`, `src/qc/mark-evidence.ts` |
| Packet + validator | `src/qc/independent.ts`, `src/qc/reviewer-host.ts` |
| Assess + enforce | `src/qc/enforce.ts` (`assessStoredImage`) |
| Verdict aggregation | `src/qc/review.ts` (`verdictFrom`, `workflowStateFrom`) |
| Failure / repair | `src/qc/failure-classification.ts`, `src/qc/repair-prompt.ts`, `src/qc/repair.ts`, `src/qc/repair-policy.ts` |
| Repair ladder storage | `src/qc/repair-ladder.ts` |
| Gates | `src/workflows/gates.ts` (`lookDevHumanGate`, expression approval helpers) |
| Live re-eval script | `scripts/live-expression-vision-reeval.ts` |
| Dashboard | `src/review/expression-qc-dashboard-data.ts`, `src/review/expression-qc-page.ts`, `src/review/server.ts` |
| Display merge | `src/review/expression-vision-reeval-display.ts` |
| Schema | `src/schemas.ts` (`qcReportSchema.checklistVersion` optional) |

---

## 3. Active SKILL.md files

| Skill | Path | Influences expression QC |
|-------|------|---------------------------|
| qc-judgement | `plugin/eros/skills/qc-judgement/SKILL.md` | Verdict vocabulary, v2_simple two semantic checks |
| image-qa | `plugin/eros/skills/image-qa/SKILL.md` | Points to `expression-checklist.ts`, repair cap |
| expressions | `plugin/eros/skills/expressions/SKILL.md` | Generation workflow; QC step references v2_simple |
| workflow-vision-reviewer | *(code-only; no separate SKILL.md)* | Instruction string in `workflow-vision-reviewer.ts` |

World Bible / expression definitions: `fixtures/the-last-letter/project.json` (`characters`, `expressions[]`) — used for **character card text** and **assigned expression label**, not for per-feature tear/mouth rules under v2_simple.

---

## 4. Checklist construction

1. `buildImageChecklist({ deliverableType: "expression_set", expressionId, references })` (`checklist-v2.ts` L205–214).
2. For Last Letter fixture rows, `buildExpressionImageChecklist` returns:
   - `character_identity` (must pass, identity refs from approved sheet views).
   - `requested_expression_present` (must pass, expected string names the assigned emotion; **no** `expression_eyes` / `expression_mouth`).
3. Technical rows are merged in `assessStoredImage` / packet build from `technicalChecks` — typically `image_readable`, `aspect_ratio`, `not_blank`, `no_unwanted_text`, `no_watermark`, `colour_match` when applicable.

**World Bible influence (v2):** Character card fields (`name`, `presentation`, `faceShape`, `eyes`, `hair`, `build`) are concatenated into `character_identity.expected`. Expression bible row `id` drives `requested_expression_present.expected`. Detailed per-expression `eyes`/`mouth` strings in fixture are **not** expanded into separate checklist rows anymore.

---

## 5. Vision reviewer evaluation

- `createWorkflowVisionReviewer` builds a packet excluding the generation prompt (`forbiddenText` validated).
- For `expression_set`, `viewInstruction` and expression-specific `mark_side` brow crops are **not** used as framing requirements; instruction explicitly says **v2_simple** and forbids tear/brow/mouth micro-requirements.
- Reference images are attached as approved identity.
- If unauthorized or no API key: semantic answers are placeholders (`SEMANTIC_UNAVAILABLE_EVIDENCE`) → `not_visible` → `needs_person` workflow state when mandatory.
- Invalid `mark_side` evidence on **non-expression** assets can still reject JSON; expression v2 checklist omits `mark_side` from mandatory semantic set.

---

## 6. Technical QC

Deterministic from decoded bytes (`measureImage`):

- Readable decode, dimensions vs expected aspect ratio, blank detection (luminance stddev), margin text score, corner watermark heuristic, optional colour stats.

Failures are hard `fail` when `mustPass` technical items fail. They do not encode expression semantics.

---

## 7. pass / fail / not_visible

- Per-item answers: `pass` | `fail` | `not_visible` (vision + validator).
- `verdictFrom` (`review.ts`): any mandatory `fail` → `fail`; mandatory `not_visible` or low confidence → `needs_person` / unresolved; all mandatory `pass` → `pass`.
- `not_visible` is **never** promoted to `pass` (`qc-judgement` skill, `enforce.ts` workflow state).
- Expression reports persisted after assess include `checklistVersion: "v2_simple"` on new `expression_set` QC (`enforce.ts` L229).

---

## 8. Mandatory checks and final verdict

Mandatory = `mustPass: true` and `checkable: true` on checklist row. v2 expression semantics: exactly two mandatory semantic items when bible row + identity refs exist.

G1 / human approval remains separate (`lookDevHumanGate`, studio routes) — QC pass does not auto-approve.

---

## 9. Validator failures

`validateIndependentVerdict` (`independent.ts`) enforces evidence contracts (e.g. `mark_side` screen/own naming). On rejection, `gemini-reviewer` can map to per-item `REVIEWER_EXECUTION_FAILED_EVIDENCE` (December fix isolates invalid mark row where possible).

**Batch note:** Historical `v1_detailed` re-eval for Kavya happy / Arjun sad failed whole JSON on `mark_side` validator → cascade `not_visible` on all semantic rows.

---

## 10. Repair prompts

`buildTargetedRepairPrompt`:

- Uses `actionableRepairFailures` (excludes `not_visible`, non-applicable, uncertainty).
- v2 corrections: `character_identity` → identity-only line; `requested_expression_present` → overall expression line without micro-feature demands.
- `PRESERVE_PRIORITY` keeps passed identity/expression fields in repair text.

---

## 11. Retries and limits

- `STILL_IMAGE_REPAIR_POLICY.maxAttempts = 3` (initial generation + up to two repairs).
- `controlledRepairStep` / `nextRepairStep`: `targetedRegenOnly`; identical prompt retry disabled.
- No repair when verdict `pass` or failures are ineligible.

---

## 12. Approval and promotion gates

- Workflow stores `qc.json` + evaluation sidecar; promotion to authoritative QC / G1 is **out of scope** for expression vision re-eval dashboard (read-only batch).
- `writeIndependentQc` does not overwrite human approval state without separate studio actions.

---

## 13. Simplified objective vs prior rules

**Necessary for product goal:**

- Character identity vs approved reference.
- Requested expression visibly present.
- Technical readability/sanity.

**Unnecessary for expression evaluation (removed from active semantic checklist):**

- `expression_eyes` tear/moisture wording.
- `expression_brows`, `expression_mouth`, `expression_emotion` as separate mandatory rows.
- Full identity stack (`age_appearance`, `skin_tone`, …) as separate expression QC rows.
- `mark_side` on expression close-ups.
- Shot `framing` / `gaze_direction` / wide-shot rules for bible-driven expression cards.

Historical `v1_detailed` answers remain on disk and display with checklist version label.

---

## 14. Rule table

| Current rule | Source file / skill | Purpose | Keep / simplify / remove | Reason |
|--------------|---------------------|---------|--------------------------|--------|
| `character_identity` | `expression-checklist.ts`, `qc-judgement` | Match approved character | **Keep** | Core product requirement |
| `requested_expression_present` | `expression-checklist.ts`, `workflow-vision-reviewer.ts` | Overall emotion visible | **Keep** | Core product requirement |
| `image_readable` … `no_watermark` | `technical-v2.ts`, `checklist-v2` | Technical sanity | **Keep** | Non-subjective safeguards |
| `expression_eyes` (tears/moisture) | historical batch / old pipeline | Micro eye spec | **Remove** (active) | False fail (Kavya sad teardrop) |
| `expression_mouth` | v1_detailed | Mouth shape | **Remove** (active) | Over-specific |
| `expression_brows` | v1_detailed | Brow angle | **Remove** (active) | Over-specific |
| `expression_emotion` duplicate | v1 | Redundant emotion row | **Simplify** → `requested_expression_present` | Single semantic question |
| `identity_matches_reference` + full identity stack | old expression QC | Identity decomposition | **Simplify** → one `character_identity` | Fewer mandatory rows |
| `mark_side` | `independent.ts`, character sheets | Scar side | **Remove** on expression path | Cascade / not expression goal |
| `expression_framing` / `framing` | legacy qc.json / shot path | Wide shot | **Remove** for bible expressions | Unrelated false positives |
| `checklistVersion` on report | `schemas.ts`, `enforce.ts` | Migration safety | **Keep** | Historical separation |
| Repair max 3 | `repair-policy.ts`, `qc-judgement` | Cost control | **Keep** | Established policy |

---

## Code references

Expression checklist (v2):

```47:120:src/qc/expression-checklist.ts
export function buildExpressionImageChecklist(input: {
  ...
}): IndependentChecklistItem[] {
  ...
  return [
    item("character_identity", ...),
    item("requested_expression_present", ...),
  ];
}
```

Persist + QC assess:

```168:209:src/workflows/run.ts
    const checklist = buildImageChecklist({ ... });
    const reviewed = deps.semanticReviewer ? await deps.semanticReviewer({ ... }) : undefined;
    const assessed = assessStoredImage({ ... semanticAnswers: reviewed?.answers ... });
    report = assessed.report;
```

Vision instruction (expression):

```84:89:src/qc/workflow-vision-reviewer.ts
    const instruction = expressionSpec
      ? `Workflow vision QC ... Expression checklist v2_simple — answer only character_identity and requested_expression_present ...`
```

Historical display merge (preserves v1 answer rows):

```103:145:src/review/expression-vision-reeval-display.ts
  const itemOrder =
    checklistVersion === EXPRESSION_QC_CHECKLIST_VERSION_LEGACY && report
      ? [ ...spec..., ...extra stored items... ]
```