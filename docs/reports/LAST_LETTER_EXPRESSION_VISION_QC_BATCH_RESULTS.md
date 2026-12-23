# Last Letter — live expression vision re-QC batch results (2026-12-16)

**Batch ID:** `evq_2026-12-16T10-23-24-158Z_3a79de19`  
**Authorization:** `AUTHORIZE PAID VISION QC` (operator-confirmed, separate from repair/generation)  
**Model:** `gemini-3.1-pro-preview`  
**Storage:** `outputs/THE_LAST_LETTER/expression-vision-reeval/evq_2026-12-16T10-23-24-158Z_3a79de19/`

Historical `assets/*/qc.json`, `qc-evaluations/*.json`, approvals, and prior ledger rows are **unchanged**. Ten new `vision_qc` ledger rows were appended.

---

## Phase 4 — Before / after

| Asset ID | Character | Expression | Old verdict | New verdict | Old failure items | New failure items | Checklist accuracy | Evidence (summary) | Verdict change |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ast_a934f737… | Arjun | angry | fail | **pass** | framing | — | Dynamic only; legacy framing removed | All checks answered | Legacy wide-shot FP removed → pass |
| ast_f7179a14… | Arjun | happy | fail | **pass** | framing | — | Dynamic only | — | Framing FP removed → pass |
| ast_69d860f8… | Arjun | neutral | fail | **pass** | (semantic gap) | — | Dynamic only | — | Prior fail without itemized legacy framing; new QC pass |
| ast_240b11ee… | Arjun | sad | fail | fail | framing | — (mark_side validator cascade) | Dynamic only | `mark_side` response rejected → all semantic `not_visible` | **Uncertain** — not a scored expression fail |
| ast_661fe2ff… | Arjun | surprised | fail | **pass** | framing | — | Dynamic only | — | Framing FP removed → pass |
| ast_2c00cc9d… | Kavya | angry | fail | **pass** | framing | — | Dynamic only | — | Framing FP removed → pass |
| ast_ffbca5fd… | Kavya | happy | fail | fail | expression_match, mouth_and_brow, framing | — (mark_side cascade) | Dynamic only | Old: open-mouth vs closed smile; New: validator rejected `mark_side` evidence → no `expression_mouth` score | **Uncertain** — mouth not re-judged; needs mark_side fix + re-run |
| ast_3f877a06… | Kavya | neutral | fail | **pass** | framing | — | Dynamic only | — | Framing FP removed → pass |
| ast_61157af2… | Kavya | sad | fail | fail | expression_match, gaze_direction, framing | **expression_eyes** | Dynamic only | Teardrop on cheek vs spec “moisture without tears” | **Genuine** expression failure under new checklist |
| ast_d305f93e… | Kavya | surprised | fail | **pass** | framing | — | Dynamic only | — | Framing FP removed → pass |

### Investigations

| Topic | Finding |
| --- | --- |
| **Open vs closed smile (Kavya happy)** | Historical fail cited open-mouth wide smile vs `small closed-mouth smile`. New run **did not produce** `expression_mouth` answers because `mark_side` evidence failed server validation (`needs_reconcile` on call `85fab396…`). |
| **Expression brows/eyes** | Kavya sad: `expression_eyes` **fail** with explicit evidence (teardrop). Others passing had consistent brow/eye passes when vision completed. |
| **Close-up vs wide** | **Seven** assets previously failed legacy `framing` (“not wide shot”); **none** use shot-wide framing under `expression_framing` close-up rule. |
| **Identity / marks** | Two assets (Arjun sad, Kavya happy) hit **mark_side evidence contract** failures; identity items became `not_visible`, not scored fails. |
| **Technical vs vision** | Technical items (readable, aspect, watermark, etc.) **pass** on all 10; disagreements are vision-only or validator-side. |
| **Non-applicable items** | No legacy `gaze_direction`, `mouth_and_brow`, or shot `framing` in new packets. |

---

## Phase 5 — Calibration summary

| Metric | Value |
| --- | --- |
| Images evaluated | **10** |
| New verdicts | **7 pass**, **0 fix**, **3 fail**, **0 needs_person** |
| Old failures likely **legacy checklist FP** (chiefly `framing`) | **7** assets moved fail → pass |
| **Genuine** expression failures identified | **1** (Kavya sad — `expression_eyes`) |
| **Uncertain** (vision/validator, not scored expression) | **2** (Arjun sad, Kavya happy — `mark_side` evidence rejection) |
| False-positive examples | Legacy `framing` wide-shot on close-up portraits (7 assets) |
| False-negative examples | Not measurable on this unlabeled set; Kavya happy mouth issue **not re-tested** due to validator abort |
| **Ledger** | 10 calls; **~$0.484** actual/reserved sum; project spend ~**$1.92**; remaining ~**$47.99** |
| Reconciliation | **8 succeeded**, **2 needs_reconcile** (`919af9b1…`, `85fab396…`) |

**Do not claim** PDF **85% / 15%** seeded-flaw targets from these 10 production images alone — a separate labeled calibration set is required.

---

## Phase 6 — Stop / recommendations

**STOP.** No regeneration, repair, or G1 actions were taken.

### Tuning recommendations

1. **`mark_side` evidence contract** — Gemini returned answers that failed `markSideEvidenceAcceptable`; fix prompts/parsing or isolated re-ask for `mark_side` before batch semantic QC. Re-run **Kavya happy** and **Arjun sad** after fix to score `expression_mouth` / identity fairly.
2. **Kavya sad** — Spec says “moisture without tears”; image shows a teardrop → either **targeted repair** (authorized separately) or clarify spec if a single tear is acceptable.
3. **Promote re-eval** — If operator accepts new verdicts, promote from `expression-vision-reeval/<batchId>/` without overwriting history (versioned promotion path TBD).

### Provider call IDs (audit)

| Asset | Call ID |
| --- | --- |
| Arjun angry | `4ba0e98d-7423-477c-b9b3-39276cbc3c48` |
| Arjun happy | `d5c08318-9105-4b78-94d6-e86a51fef3a0` |
| Arjun neutral | `01603416-1076-40a5-9da6-4d72ec0d7cd7` |
| Arjun sad | `919af9b1-f9eb-4306-9e86-11507ade286f` |
| Arjun surprised | `5c05c925-cb36-435c-8067-ff35afab4367` |
| Kavya angry | `1ff408b1-0526-48a2-9ba1-76448dc73407` |
| Kavya happy | `85fab396-2309-4825-901d-4eaa2ec1e03d` |
| Kavya neutral | `35c2fd36-fe44-4dd2-bdab-3880a659958d` |
| Kavya sad | `f01cf04b-2805-431e-90e8-8ac4a37f2e58` |
| Kavya surprised | `20e2fef3-64c2-448f-91d4-dfe0eef4973e` |

---

## Uncertainty resolution (2026-12-16, code-only — no new vision calls)

### Phase 1 — `mark_side` contract root cause

| Layer | Finding |
| --- | --- |
| **Symptom** | Ledger calls `919af9b1…` (Arjun sad) and `85fab396…` (Kavya happy): HTTP 200, `ambiguous_response`, error `mark_side pass or fail must name screen-side and own-side in the evidence.` |
| **Parser** | `normalizeGeminiReview` → `mapCheck` called `markSideEvidenceAcceptable`; on failure it **rejected the entire JSON**, so `workflow-vision-reviewer` injected `executionFailedAnswers` on **all** semantic items (`semanticAvailable: false`). |
| **Model** | Gemini returned plausible mark descriptions (cheek / under-eye) **without** required **screen-side** vocabulary (`screen-left`, `image-right`, etc.). Own-side phrases sometimes appeared but **SCREEN_SIDE** regex did not match bare “right cheek”. |
| **Prompt** | Default instructions emphasized **eyebrow scar** language (Aarav-era); Last Letter marks are **own-left cheek scar (Kavya)** and **own-right under-eye mole (Arjun)**. |
| **Cascade** | One invalid `mark_side` row blocked **independent** scoring of `expression_mouth`, `expression_eyes`, identity, etc. |

**Fix (shipped, no regeneration):**

1. **`mark_side` isolation** — Invalid mark evidence → single checklist row set to certified `not_visible` with `markSideUncertifiedEvidence()`; **other** `checks[]` entries are accepted (`src/qc/gemini-reviewer.ts`).
2. **Prompts** — Character-specific `markSideInstruction` from World Bible marks; expression-safe framing; explicit screen + own-side requirement (`workflow-vision-reviewer.ts`, `gemini-reviewer.ts`).
3. **SCREEN_SIDE regex** — Accept `image-left` / `image-right` and cheek/eye placement phrases (`src/qc/mark-evidence.ts`).

Identity / mark-side **requirements are not weakened** — non-compliant model wording is **not** promoted to pass; it becomes **uncertified** `not_visible` on `mark_side` only.

### Phase 2 — Re-evaluate Kavya happy + Arjun sad (pending authorization)

**Not executed in this task.** Expected paid vision QC:

| Item | Value |
| --- | --- |
| Assets | `ast_ffbca5fd-ae3c-4730-ae1a-bc824689465f` (Kavya happy), `ast_240b11ee-f2ad-40b7-841f-20f6bbf351c6` (Arjun sad) |
| Model | `gemini-3.1-pro-preview` |
| Calls | **2** |
| Images per call | **7** (target + 4 references + 2 eyebrow crops) |
| Estimate | **~$0.0524 / call**, **~$0.1048 total** (quote ceiling; actual from ledger after run) |

After separate operator authorization (`AUTHORIZE PAID VISION QC`):

```bash
EROS_OUTPUT_ROOT=outputs EROS_AUTHORIZE_VISION_QC_BATCH="AUTHORIZE PAID VISION QC" \
  npx tsx scripts/live-expression-vision-reeval.ts --execute \
  --assets ast_ffbca5fd-ae3c-4730-ae1a-bc824689465f,ast_240b11ee-f2ad-40b7-841f-20f6bbf351c6
```

Prior batch JSON under `evq_2026-12-16T10-23-24-158Z_3a79de19/` is preserved; a **new** batch id and new `reevalId` / ledger rows will be created.

### Phase 3 — Kavya sad (`ast_61157af2-b41d-4777-a079-5cdf3a4bb28a`)

**World Bible** (`fixtures/the-last-letter/project.json`, expression `sad` / `CHAR_KAVYA`):

- **Eyes:** `gaze lowers slightly, moisture without tears`
- **Brows:** inner brows drawn together  
- **Mouth:** corners downturned  

**Vision evidence (batch, scored):** `expression_eyes` **fail** — *“Moisture is visible, but there is a distinct teardrop on her cheek, contradicting 'moisture without tears'.”*  
`mark_side` **pass** with compliant wording (*own left cheek, screen-right*).

**Assessment:**

| Question | Answer |
| --- | --- |
| Are tears prohibited? | **Yes** — spec text forbids tears; permits moisture only. |
| Does the image show a tear? | **Per Gemini** — distinct teardrop on cheek (human Studio confirmation still advised). |
| Is the rule unambiguous? | **Yes** for QC automation; creative edge case (single tear vs “moisture”) is a **product** decision. |

**Recommendation:** **(1) Preserve requirement and repair the image** (authorized targeted regen/repair separately). Option **(2) revise expression spec** only after explicit owner decision — do not auto-relax QC.

### Phase 4 — Seven passing images (batch `evq_…3a79de19`)

Manual verification against manifest + batch JSON:

| Check | Result |
| --- | --- |
| Target `sha256` matches `evaluation.sha256` | **7/7 yes** |
| `semanticAvailable: true` | **7/7** |
| Mandatory items non-pass (excl. execution-failed placeholders) | **0** on all seven |
| `Vision reviewer execution failed` evidence | **0** on all seven |
| Provider call succeeded (not `needs_reconcile`) | **7/7** (angry/happy/neutral/surprised × both characters) |

Passes are **credible under dynamic checklist** but still **non-authoritative** until promotion; operator should spot-check identity on happy/surprised before bulk promote.

### Phase 5 — Promotion readiness (proposal only — no promotions run)

Extend existing `promoteAuthoritativeQc` (`src/qc/authoritative-qc.ts`):

1. **Source** `expression_vision_reeval` with `expressionReevalId`, `batchId`, `assetSha256`.
2. **Preconditions:** `qcStillApplies`; references in reeval JSON still **current** and hashes match; `semanticAvailable`; no uncertified `mark_side` (`not_visible` from contract failure blocks promote unless operator accepts deviation).
3. **Writes:** `qc-authoritative.json` + `qc-evaluations/` + `qc-promotions/qcp_*.json`; **`qc.json` placeholder untouched** (already implemented).
4. **Gates:** `assessStoredImage` / look-dev completeness read **effective** QC only after promotion.

### Phase 6 — UI

Dedicated read-only page (bypasses stale Studio HTML):

- **URL:** `/the-last-letter/expression-qc` (`Cache-Control: no-store`, build stamp `2026-12-16-expression-qc-v2`).
- Link also on main `/the-last-letter` Expressions section.

**Remaining blockers**

1. Authorized **2-call** re-QC for Kavya happy + Arjun sad after code fix.  
2. **Kavya sad** — repair vs spec change (owner).  
3. **Promotion tool** — implement `promoteExpressionVisionReeval()` CLI (not built in this task).  
4. **2** ledger rows still `needs_reconcile` from original batch (billing only; re-run supersedes operationally).