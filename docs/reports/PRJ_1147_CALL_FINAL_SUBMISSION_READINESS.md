# PRJ_1147_CALL — Final submission readiness (Module 2)

**Date:** 2026-12-21  
**Assignment authority:** `Harsha_Image_Generation.pdf` (9 pages, 10 Dec 2026)  
**Content authority:** World Bible rev **57**, handoff `928b7763-ce89-4104-8ec5-cc555f73b2a0`, checksum `d5f5cb7b9fb9aa5a7715cfee8375573198dbcc686cb9e98e579e61b08bfd674d`

## Harsha Module 2 compliance matrix

| Assignment requirement | Status | Evidence |
|------------------------|--------|----------|
| Character designs | Partial | 8/8 manifest; designs + Opus batch `345021c2` in progress |
| Reference sheets (views) | Partial | 32/32 generated; Opus QC in progress |
| **Expressions per main character** | **In progress** | Manifest generator extended (`B_expression`); `requiredExpressions` enabled for PRJ_1147; **not yet generated** |
| Costumes per story day | Partial | 9/9 images; corrected v1 batch mostly **false fail** (no refs in packet); **v2 batch running** with refs |
| Props + scale | Partial | 19 images; historical Gemini **wrong laptop packet**; prop **smoke re-QC running** |
| Locations + scene keys | Partial | Generated; many **blocked** on technical QC for corrected Opus |
| Storyboard images | **Not in 88 manifest** | Requires Rishi shot marking — report exact missing handoff |
| Keyframes / FRAME_PATCH | **Not in 88 manifest** | Requires Charith strategy — not claimed complete |
| GPT Image 2 routing study | **Not done today** | Nano Banana in use; documented as remaining WP1 |
| Independent QC + repair ladder | Partial | Packet identity fixed; `g1_only` refs for QC; enforcement gaps partially addressed |
| Asset Manager provenance | Partial | Local `outputs/` + ledger; not claimed as GCS upload complete |
| QC calibration ≥85% | **Not measured today** | Seeded tests + prop identity unit tests added |

## World Bible / packet identity (P0)

**Root cause (confirmed):** `buildImageChecklist` passed `character?.code` instead of `input.entityCode` → props used `project.props[0]` (laptop).

**Fixes verified in code + tests:** `checklist-v2.ts`, `world-bible-qc-context.ts`, `get-qc-packet-for-asset.ts`, `qc-packet-identity-validation.ts`, `semantic-answer-validation.ts`, `record-independent-verdict.ts`.

**Post-fix packet examples:** `PROP_OLD_CASSETTE_PLAYER` expects cassette text; `PROP_ANANYA_PHONE` expects phone; laptop only on `PROP_ANANYA_LAPTOP`.

## Costume corrected batch audit (v1)

Batch `prj_1147_opus_reqc_corrected_2026-12-21_fa04e454`: **9/9 FAIL** — audit shows **most are not genuine garment failures**:

- **Garment + story-day criteria often PASS** with detailed evidence.
- **0 reference images in packet** → identity not checkable → overall `fail` / `needs_person`.
- Full table: `outputs/PRJ_1147_CALL/PRJ_1147_COSTUME_CORRECTED_AUDIT.md`

**Remediation:** `qcApprovedReferences` now treats **current + qc pass** refs as QC-visible under `g1_only`. Re-QC batch: `prj_1147_opus_reqc_corrected_costumes_v2_2026-12-21_cc36e6e8` (running).

## Claude Opus batches

| Batch | Purpose | Status |
|-------|---------|--------|
| `prj_1147_opus_reqc_2026-12-21_345021c2` | Original eligible set | In progress / historical |
| `prj_1147_opus_reqc_corrected_2026-12-21_fa04e454` | Costumes v1 (bad refs) | **Complete 9 fail** — audit above |
| `prj_1147_opus_reqc_corrected_costumes_v2_2026-12-21_cc36e6e8` | Costumes with refs | **Running** |
| `prj_1147_opus_reqc_prop_smoke_2026-12-21_f6ee818b` | Phone + cassette | **Running** |

## Prop audit (historical Gemini)

Historical `qc.json` on non-laptop props often cites **"not a laptop"** — **invalid QC mapping**, preserved as history only. Corrected semantic QC must use fixed packets (smoke + future full prop batch).

## Expressions

- Assignment D.1 #2 requires expression sets from **approved sheet**.
- Handoff has **no expression bible rows**; script/keyframe inference now enabled via `requiredExpressions` for `PRJ_1147_CALL`.
- Manifest builder adds `B_expression` rows when manifest is regenerated.
- **Generation blocked** until reference QC gates allow `runExpressions` (existing architecture).

## Spend

**~$8.78 USD** provider ledger (`usage_calculated`, 278 calls). Reconcile after today’s Opus batches complete.

## Gallery

- Local: http://127.0.0.1:4210/prj1147  
- Public: <tunnel-url>/prj1147  

Shows expected identity, Gemini hist, Claude hist, Claude corrected, criterion drill-down, laptop false-fail warning on props.

## G1 readiness

**Not ready.** Remaining blockers:

1. Complete corrected Opus QC (costumes v2, props, blocked technical rows).
2. Expression generation after reference gates.
3. Storyboard/keyframes scope from Rishi/Charith.
4. Genuine failures repaired through capped ladder only.
5. Human Studio approval separate from machine QC.
6. 161 `to_confirm_at_g1` handoff items.

## Tests

- `tests/unit/qc-prop-packet-identity.test.ts` — **5/5 pass**

## Reports

- `docs/reports/PRJ_1147_CALL_CLAUDE_OPUS_QC_AND_REPAIR_RESULTS.md`
- `outputs/PRJ_1147_CALL/PRJ_1147_COSTUME_CORRECTED_AUDIT.md`