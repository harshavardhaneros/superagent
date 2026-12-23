# Aarav complete workflow report — 15 December 2026

This report follows Aarav from the first real Nano Banana 3 design calls through the expression-set stage. It uses the stored files under `outputs/AARAV_DEMO/` and the shared ledger `outputs/FIRST_LIGHT_DEMO/provider_calls.json`. It does not treat usage-calculated amounts as invoices.

## Current position (manifest truth)

As of the last write to the asset manifest, **no image has an active Studio approval**. All three designs show `approval.state: pending`. No reference-view asset, expression asset, `g1.json`, or costume asset exists for Aarav.

So for a fresh Studio run, **you have not left a selection on the books**. You can approve from the beginning on http://127.0.0.1:4173/aarav.

## What the approval log shows (audit truth)

Studio decisions are appended to `outputs/AARAV_DEMO/review-audit.jsonl`. That log is append-only. Clearing a selection updates the manifest but **does not erase** earlier lines.

| Time (UTC) | Audit id | Asset | Decision | Result | Meaning |
| --- | --- | --- | --- | --- | --- |
| 11:02:50 | `rev_0b9d9ff3-…` | Fuller natural brows (`ast_730a131a-…`) | approve, harsha | **applied** | One Studio approval was stored. QC was fail, so the pipeline did not start reference views. |
| 11:11:47 | `rev_991223c4-…` | Same | approve again | refused | Already approved at that moment. |
| 11:12:07 – 11:15:14 | eight rows | Part off his own right (`ast_b7ade2f3-…`) | approve, harsha | refused | Another concept was already approved. These clicks did **not** change the manifest. |
| 11:19:18 | `rev_clear-1797333558153` | Fuller natural brows | cleared, harsha | applied | Selection returned to pending so you could choose again. |

There are **no** `reject` or `revision_requested` rows. Nothing after 11:19:18 appears in the audit.

**How to read this with “I did not start approving”:** The manifest today matches a clean slate. The log still shows one real approval that was later cleared, plus refused duplicate or blocked clicks. Refused rows are not approvals.

## End-to-end workflow (designs → expression set)

```mermaid
flowchart TD
  A[Stage 1: Three character designs] --> B[Independent QC per design]
  B --> C{Studio approves one design}
  C -->|QC pass + studio channel| D[Stage 2: Four reference views]
  C -->|QC fail| E[Saved only. Views stay empty]
  D --> F[QC + Studio approve each view]
  F --> G[G1 Look and Voice lock]
  G --> H[Stage 3: Five expression images]
  H --> I[QC + Studio approve each expression]
  I --> J[Expression set complete for gates]
  J --> K[Costume and later stages]
```

| Stage | Deliverable | Gate to start | Aarav status |
| --- | --- | --- | --- |
| 1 | Three design portraits | Authorized paid calls, ledger reserve | **Done** — 3 real images |
| 1b | Independent QC | Vision reviewer after generation | **Done** — 1 pass, 2 fail |
| 1c | Studio design selection | Human approve on review page, `channel: studio` | **Not active** — all pending |
| 2 | front, three_quarter, back, profile | Selected design must **QC pass** and be Studio-approved; live studio calls Nano Banana | **Not started** — 0/4 |
| 2b | QC + Studio per view | Per image | **Not started** |
| 2c | G1 | Four views QC pass + Studio-approved; recorded in `g1.json` | **Not recorded** |
| 3 | Expression set | G1 + reference library ready | **Not started** — 0/5 |
| 3b | QC + Studio per expression | Per image; QC pass does not approve | **Not started** |
| 4 | Costume `AARAV_DAY_01` | Every required expression QC pass **and** Studio-approved | **Blocked** (no expressions) |

Required expressions for this fixture (from `SC001_SH010` and the neutral keyframe):

| Expression | Why it is required |
| --- | --- |
| neutral | Keyframe: calm and neutral before later expressions |
| happy | Shot action names happy |
| sad | Shot action names sad |
| angry | Shot action names angry |
| surprised | Shot action and eyeline name surprised |

Props, locations, scene keys, storyboards, and keyframes are out of scope for this report unless costume is reached after expressions.

## Stage 1 — Generated designs

Run id: `aarav-real-2026-12-15`. Mode: real. Repairs: not authorized.

| Display name | Option id | Asset | QC | Studio approval (manifest) |
| --- | --- | --- | --- | --- |
| Part off his own right | off-centre-part | `ast_b7ade2f3-1067-4cbe-90f0-2dec34b4c48a` | **pass** | pending |
| Fuller natural brows | waves-tucked-own-right | `ast_730a131a-3ee4-4150-82ee-7b3438d830d2` | **fail** | pending (cleared) |
| Centred part | looser-wave-ends | `ast_62862ece-b515-4200-a8ff-0c890a7c9184` | **fail** | pending |

Provider: `gemini-nano-banana-3`, Developer API, 1K, 864×1152 PNG.

| Design | Call id | Usage-calculated |
| --- | --- | ---: |
| Part off his own right | `e3f8fdc3-0e5e-41c9-9c6e-da53c8ad7bb2` | $0.03985950 |
| Fuller natural brows | `2cb28613-2039-4a94-b993-745bbd8d1a90` | $0.04008450 |
| Centred part | `8a9e0e0f-ca20-4a6d-8a78-8af04b8f695c` | $0.03894900 |

**Design-stage image total:** $0.11889300 usage-calculated.

`candidate-comparison.json` still lists QC fail on all three rows from ranking time. **`qc.json` on each asset is authoritative** after independent vision QC.

Informational recommendation (not a selection): `ast_730a131a-…` (Fuller natural brows). That row is QC fail and is not eligible to start the sheet.

### QC checklist — why two designs failed

Reviewer: `qc-reviewer`, model `gemini-3.5-flash`. Brief mark: small scar on **own-right eyebrow** (screen-left when facing camera).

**Failed required item (both fails):** `mark_side` — no visible scar on that eyebrow.

All other required items **passed** on both failed images: `image_readable`, `aspect_ratio`, `not_blank`, `no_unwanted_text`, `no_watermark`, `age_appearance`, `body_proportions`, `skin_tone`, `eye_colour`, `hair_style`.

**Part off his own right** passed every required item including `mark_side` (scar visible screen-left / own right).

Vision QC spend for the three designs: **$0.03436650** (not on the image ledger).

## Stage 2 — Reference views (not started)

**Trigger (live studio):** Studio approve a design with `qcStatus: pass`. The review server then calls `advancePipeline` → `runReferenceSheet` for missing views.

**If Studio approves a QC-fail design:** The approval is saved. `sheetStartBlock` refuses the sheet. No paid view calls.

**Expected output:** Four separate images parented to the selected design:

- front  
- three_quarter  
- back  
- profile  

Each needs independent QC pass and its own Studio approval. Expressions stay blocked until all four are Studio-approved.

**Planned paid calls:** 4 (one per view), same ledger project `FIRST_LIGHT_DEMO`, no repairs unless separately authorized.

## Stage 2c — G1 (not started)

**Trigger:** After the fourth view is Studio-approved and each view QC qualifies, the review handler may write `g1.json` with `channel: studio`, reviewer name, and the four view asset ids.

**Aarav:** No `outputs/AARAV_DEMO/g1.json`.

## Stage 3 — Expression set (not started)

**Trigger:** `referenceLibraryReady` — selected QC-pass design, four views stored, each view QC pass + Studio-approved, G1 record matching those ids.

**Expected output:** Five separate expression images (not one collage):

| Expression | Asset (expected) |
| --- | --- |
| neutral | not generated |
| happy | not generated |
| sad | not generated |
| angry | not generated |
| surprised | not generated |

Each expression needs QC pass and Studio approval. Completing QC on all five does **not** approve them and does **not** write G1.

**Planned paid calls:** 5, unless a call is lost or blocked by the ledger (then the workflow stops without retrying ambiguous responses).

**After expressions:** Costume reference for `AARAV_DAY_01` remains blocked until every required expression is QC pass **and** Studio-approved.

## Budget and ledger (generation)

Historical `FIRST_LIGHT_DEMO` rows are unchanged. After the three Aarav design calls the stored capacity on the review page was:

- Successful calls: 14  
- Remaining call slots: 10  
- Remaining dollars: $4.47286700  
- Reserved: $0.52713300  

Completing the character path through expressions (4 views + 5 expressions, no repairs) would add **9** more base generation calls beyond the 3 already done, **12** total for designs + views + expressions.

## What to do next (demo)

1. Open http://127.0.0.1:4173/aarav (live studio).  
2. Approve **Part off his own right** (QC pass) to start the four reference views. Watch the status control switch to **Generating the next images…**  
3. After views appear, QC and Studio-approve each view.  
4. Confirm G1 is recorded.  
5. Allow expression generation, then QC and Studio-approve each of the five expressions.

Approving **Fuller natural brows** or **Centred part** again will save the choice but will not generate views, because both are QC fail.

## Related files

| File | Role |
| --- | --- |
| `outputs/AARAV_DEMO/review-audit.jsonl` | Append-only Studio decision log |
| `outputs/AARAV_DEMO/manifest.json` | Current approval and lineage |
| `outputs/AARAV_DEMO/assets/*/qc.json` | Independent QC verdicts |
| `outputs/AARAV_DEMO/qc-spend.json` | Vision QC costs |
| `outputs/FIRST_LIGHT_DEMO/provider_calls.json` | Generation ledger including Aarav rows |
| `docs/reports/AARAV_STUDIO_PROGRESS_2026-12-15.md` | Shorter day-one progress summary |