# Aarav QC Layer — Reference Alignment Report

**Project:** `eros-image-pipeline` (`/devwork/harsha/super_agent`)  
**Date:** 2026-12-16  
**Scope:** Independent image QC for Aarav reference views (`gemini-3.1-pro-preview`), aligned to `Harsha_Image_Generation.pdf` and reference ZIPs.  
**Constraints honoured:** No new Nano Banana generation, no new paid Gemini QC during this work, no historical `qc.json` / approval / ledger rewrites, expression generation not started.

---

## 1. PDF requirements mapping (contract)

> **Note:** `pdftotext` is not installed in this environment; PDF text was not machine-extracted. Mapping below follows the sections named in the audit brief and the shared schema already implemented in-repo (`pass` / `fail` / `not_visible` per item; overall `pass` / `fix` / `fail`; reviewer `qc-reviewer`; evidence on every checkable item).

| PDF area | Requirement (brief) | Current implementation |
|----------|---------------------|-------------------------|
| **C.2 Common QC schema** | Checklist items with `pass` / `fail` / `not_visible`; overall verdict; evidence | `src/qc/independent.ts` `validateIndependentVerdict`, `src/qc/review.ts` `verdictFrom` |
| **C.4 Automatic correction loops** | Repair ladder before human | `src/qc/repair.ts` `controlledRepairStep` (unchanged routing; Nano Banana only for generation) |
| **D.1 Responsibilities** | Independent reviewer; no generation prompt in packet | `buildIndependentPacket`, `assertPromptAbsent`, `assessStoredImage` |
| **D.3 MCP tools** | Packet + verdict tooling pattern | Local equivalents: `reviewer-host.ts`, `getQcPacket` tests |
| **D.4 WP1/WP2** | Facts → checklist | `buildImageChecklist` + `adjustReferenceViewChecks` |
| **D.4 WP5 Image QA** | Vision QC + regeneration gates | `createWorkflowVisionReviewer`, gates in `workflows/gates.ts` |
| **D.6 Tests & docs** | Regression tests | `tests/unit/qc-layer-reference-alignment.test.ts` + existing QC suite (189 tests pass) |

**Deliberate divergence from v2 ZIP:** v2 film QC uses `small_flaw` / `big_flaw` in places; this repo keeps PDF overall verdicts `pass` / `fix` / `fail` only.

---

## 2. v2 ZIP implementation analysis (`superagent-v2multi-main.zip`)

Inspected (via ZIP): `production/apps/production/src/qc/packet.ts`, `qc/review.ts`, `qc/face.ts`, `rules/qc-checklist.ts`, `rules/qc-verdict.ts`, workers/routes (paths as in brief).

**Useful patterns adopted (conceptually, not copied verbatim):**

- **Packet currency:** `packet_id` hashes target, checklist, measured numbers, and evidence images; verdicts name `packet_id` and go stale when inputs change (`independent.ts` `packetId`, `qcStillApplies`).
- **No prompt in packet:** Explicit refusal if generation text appears in serialized packet.
- **Labelled evidence images:** References and crops with roles before bytes (now mirrored in `prepareVisionRequest` + `expandReviewerImages`).
- **Checklist from facts:** Project card → items with `checkable` / `mustPass` / `expected`.
- **Face crops for mark inspection:** v2 `face.ts` → our `face-crops.ts` / `faceHalves` / eyebrow crops in packet.

**Not imported:** DB-backed review rows, film/scene levels, v2 flaw enums, multi-take neighbourhood packets.

---

## 3. Openspur ZIP analysis (`superagent-openspur-ours-main.zip`)

Structure parallels v2 with project-specific wiring; no additional QC semantics beyond v2 were required for Aarav still-image reference QC. Comparison focused on v2 as primary.

---

## 4. Capability comparison table

| Capability | v2 reference | Openspur reference | Current (after this work) | Required change (status) |
|------------|--------------|--------------------|---------------------------|---------------------------|
| Packet construction | Hash of facts + images + checklist | Similar | `buildIndependentPacket` + `packetId` | **Done** — labels in vision request |
| Checklist construction | Fact-driven `buildChecklist` | Similar | `buildImageChecklist` + `adjustReferenceViewChecks` | **Done** — view-specific applicability |
| Reference image handling | Approved refs only, labelled | Similar | Parent design as Image 1; unapproved stripped | **Done** |
| Face crops | `face.ts` regions | Similar | `expandReviewerImages`, eyebrow labels | **Done** |
| Image resizing | Thumbs / limits in packet | Similar | Full frame 864×1152 sent; crops expanded in pipeline | **Verify** on next authorized vision call |
| Vision instructions | `PACKET_INSTRUCTIONS` | Similar | `prepareVisionRequest` system text | **Done** — full-frame before crops, not_visible rules |
| Structured JSON | Schema enforced | Similar | `responseSchema` + `parseVisionReview` | **Done** — malformed → `VisionReviewError` |
| Evidence validation | Verdict rules | Similar | `validateIndependentVerdict` + mark/side helpers | **Done** — `not_visible` explanation for visual items |
| `not_visible` handling | Distinguish from N/A | Similar | `notVisibleEvidenceAcceptable`; placeholders excluded from verdict | **Done** |
| Overall verdict | pass / fix / fail (film mapping) | Similar | `verdictFrom` + mandatory-gap guard | **Done** |
| Repair ladder | Attempt limits | Similar | `controlledRepairStep` | **No change** |
| Human escalation | Board / holds | Studio review | `needs_person`, Studio two-state display, separate approval | **Done** (Studio layer prior + preserved) |
| Audit / packet currency | `packet_id` in DB | Similar | `packetId`, `qc-evaluations`, authoritative QC promotion | **Done** |

---

## 5. Root cause of excessive `not_visible` (verified)

Three distinct sources were traced on **live Aarav assets** (see `docs/reports/aarav-qc-layer-audit.snapshot.json` and supplemental `outputs/AARAV_DEMO/qc-vision-reference-gemini-3.1-pro-2026-12-15.json`):

1. **Disconnected vision placeholders (dominant in older `assets/*/qc.json`):** When `semanticRuntimeReady === false` or the workflow reviewer is unauthorized, `answersFor` fills semantic items with `No image-understanding reviewer is connected…` These are **not** Gemini judgements. They were previously indistinguishable from visual `not_visible` in verdict/display logic.

2. **Supplemental Gemini 3.1 Pro run (2025-12-15):** Real vision answers are mostly **pass/fail** on `mark_side` and identity; not blanket `not_visible`. Example: three-quarter `mark_side` **fail** (“No subtle scar…”), profile **fail** (orientation vs crop confusion), front **mark_side pass** while overall supplemental verdict **fail** / `needs_person` on other items.

3. **Execution / validation conflation (fixed in code):** Malformed JSON throws `VisionReviewError`; visual `not_visible` now requires explanatory evidence; semantic placeholders and `Vision reviewer execution failed` are excluded from `verdictFrom` inputs via `answersForVerdictLogic`.

**Conclusion:** Pipeline stalls were often **observation incomplete** or **placeholder semantics**, not Gemini refusing to see faces. Where Gemini did run, failures are substantive (mark_side, orientation), not generic `not_visible`.

---

## 6. Per-view audit records (summary)

| Asset | View | Input size | Stored QC | Placeholder visual answers? | Supplemental Gemini 3.1 (mark_side) |
|-------|------|------------|-----------|-----------------------------|--------------------------------------|
| `ast_cfa448a7-…` | front | 864×1152 | authoritative pass | No | pass (scar screen-left / own-right) |
| `ast_a81bb496-…` | three_quarter | 864×1152 | authoritative + supplemental | No | fail (scar not seen on own-right brow) |
| `ast_ff249c94-…` | back | 864×1152 | authoritative pass | No | overall pass (no mark_side check) |
| `ast_5ee95253-…` | profile | 864×1152 | fail / needs_person | No | fail (profile faces screen-right; scar not in profile view) |

Checklist after this work:

- **Back:** `mark_side`, `eye_colour`, etc. `checkable: false`; `view_consistency` disabled for single-view QC.
- **Three-quarter:** adds `view_orientation` (must-pass).
- **Profile / front:** scar and identity copy aligned to visible features.

Full machine-readable audit: `docs/reports/aarav-qc-layer-audit.snapshot.json`  
Regenerate: `node --experimental-strip-types scripts/audit-aarav-reference-qc-layer.ts`

---

## 7. Example QC packet (per reference view)

**Common packet contents (vision request order):**

1. Text: `Image 1: target — {view} reference (full frame) (asset …)` + PNG bytes  
2. Text: `Image 2: reference — approved parent design (Image 1 identity)` + parent PNG  
3. Text: `Image 3/4: … eyebrow crops` + crop PNGs  
4. Character card summary (text only)  
5. View instruction (front / ¾ / profile / back)  
6. Checklist JSON (`checkable`, `mustPass`, `expected` only)

**Not included:** generation prompt, recipe text.

**Packet identity:** `packetId` in `IndependentQcPacket`; tied to asset `sha256`, `inputsHash`, checklist, references, image labels.

---

## 8. Updated checklist design

Implemented in `src/qc/reference-view-checklist.ts`:

| View | Checks (checkable) |
|------|--------------------|
| **Front** | Identity, age, skin, structure, hair, brows/stubble, own-right scar when visible |
| **Three-quarter** | Identity, proportions, hair/stubble, scar when observable, **view_orientation** |
| **Profile** | Silhouette, nose/jaw/forehead, hair/stubble, scar only if relevant brow visible |
| **Back** | Rear hair, neck silhouette, costume/build — **no** face identity or eyebrow marks |
| **All single-view** | `view_consistency` → `checkable: false` (not N/A pass) |

Distinctions enforced in validator/tests:

- `checkable: false` ≠ `not_visible`  
- Placeholder / execution strings ≠ visual `not_visible`  
- Mandatory visual `not_visible` does not yield overall `pass`

---

## 9. Reviewer prompt and schema

**Model:** `gemini-3.1-pro-preview` only (`src/qc/vision-model.ts`).  
**Builder:** `prepareVisionRequest` in `src/qc/gemini-reviewer.ts`.

Key instruction additions:

- Label before every image; inspect **full frame first**, then crops for `mark_side`.  
- Do not mark entire face `not_visible` when face is visible.  
- `not_visible` only with occlusion/framing/resolution explanation.  
- Screen-side and own-side language for side-sensitive items.

**Schema:** `{ "checks": [ { "item", "answer", "evidence", "confidence" } ] }` — parse failures raise `VisionReviewError`, not silent `not_visible`.

---

## 10. Verdict and repair ladder

- **Validator:** `validateIndependentVerdict` — coverage, evidence length, visual `not_visible` quality, mark_side rules, overall verdict consistency, no semantic pass when `semanticAvailable === false`.  
- **Workflow state:** `answersForVerdictLogic` + `enforce.ts` — placeholders excluded; observation pending → `workflowState: clear` with incomplete identity flag.  
- **Repair:** `controlledRepairStep` unchanged — same request → revised prompt → edit (if ever supported) → model change (not used for NB3) → `needs_person`.  
- **Studio:** QC PASS / NEEDS HUMAN REVIEW separate from Studio approval; G1 requires technical gate + four Studio approvals.

---

## 11. Human escalation

- Unresolved mandatory checks or `needs_person` → Studio **NEEDS HUMAN REVIEW** (`deriveAaravReferenceStudioDisplay`).  
- Human approve/reject via `recordReviewDecision`; no fabricated decisions.  
- Hard technical fail → **REPAIR REQUIRED**; not Studio-approvable.

---

## 12. Tests and typecheck

| Command | Result |
|---------|--------|
| `npm run typecheck` | Pass |
| `npm test` | **189/189 pass** |

New/extended coverage: `tests/unit/qc-layer-reference-alignment.test.ts` (applicability, placeholders, `not_visible` evidence, packet labels, Meera `view_consistency` unchanged).

Tests that depend on Aarav outputs now use **temp copies** (and strip `g1.json` where needed) so live Studio approvals on `outputs/AARAV_DEMO` do not flake tests.

---

## 13. Code changes (this alignment)

| File | Change |
|------|--------|
| `src/qc/reference-view-checklist.ts` | View-specific items; disable `view_consistency` on single-view QC; `view_orientation` for ¾ |
| `src/qc/independent.ts` | `not_visible` evidence rules; skip placeholder validation |
| `src/qc/observation-state.ts` | `answersForVerdictLogic`, execution-failed marker |
| `src/qc/enforce.ts` | Verdict/workflow use filtered answers |
| `src/qc/not-visible-evidence.ts` | Visual `not_visible` acceptance helper |
| `src/qc/gemini-reviewer.ts` | Labelled images + instructions |
| `src/qc/workflow-vision-reviewer.ts` | Packet labels; execution-failed vs disconnected |
| `scripts/audit-aarav-reference-qc-layer.ts` | Offline audit |
| Tests | `qc-layer-reference-alignment`, studio/review isolation fixes |

---

## 14. Remaining blockers / unverified

| Item | Status |
|------|--------|
| **Visual QC quality after prompt/packet changes** | **Unverified** — no new paid Gemini call in this task |
| **End-to-end packet hash match on wire** | **Unverified** — compare `packetId` on next authorized review |
| **PDF line-by-line trace** | **Unverified** — install PDF text extraction for formal compliance sign-off |
| **Targeted image edit step** | **Not supported** by Nano Banana adapter (repair ladder stops at `needs_person`) |
| **Promote supplemental vision to authoritative without human process** | Product decision — supplemental file explicitly did not rewrite `qc.json` |

**Trust criteria (per brief):** Unit tests passing is necessary but not sufficient. Before trusting the layer for production gating, run **one authorized** `gemini-3.1-pro-preview` review per view with the new packet, manually inspect images + JSON, and confirm verdicts match checklist semantics.

---

## 15. What was *not* done

- Expression or costume generation  
- New provider spend or ledger changes  
- Rewriting stored Aarav `qc.json` / Studio approval / `g1.json` on disk  
- Importing v2 `small_flaw` / `big_flaw` enums  

---

*Report generated as part of the Deep QC Layer audit. Mock/offline: audit snapshot + unit tests. Verified on disk: supplemental Gemini JSON, authoritative QC reads, asset dimensions.*