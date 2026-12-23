# THE LAST LETTER — Latest Claude Opus re-QC run report

**Date:** 2026-12-18  
**Live batch ID:** `tll_v2_simple_reqc_live_2026-12-18_prep`  
**Dry manifest:** `tll_v2_simple_reqc_dry_2026-12-18T06-54-47-074Z_fad687de`  
**Model:** `claude-opus-5-5` (Claude Code login)  
**Dashboard:** <tunnel-url>/

## Executive summary

| Category | Count |
| --- | ---: |
| Eligible for Opus re-QC | 22 |
| Reviewed | 22 |
| **Pass** | **17** |
| **Fail** | **5** |
| Excluded (technical `no_watermark` only) | **3** |
| Total provider cost | **USD 2.766387** |

Opus was **not** run on the three watermark-blocked assets. All other assets used task-specific **v2_simple** checklists (no v1 / generic fallback).

---

## 1. Failure list and reasons (5 images)

For each fail, the **overall verdict is fail** because at least one **must-pass semantic item** failed. Identity or defect checks often still **passed**.

### 1.1 Kavya Raman — character design option

| Field | Value |
| --- | --- |
| Asset ID | `ast_0c19519e-2b15-4ce3-856c-702e3e5f3847` |
| Checklist | `character_design_v2_simple` |
| Failed item | **`design_matches_character_brief`** |
| Passed item | `no_major_visual_defects` |

**Reason (Opus):** Overall likeness matches the bible (Indian woman, late 20s, oval face, hair, build, etc.), but the **required identifying mark is missing**: when facing camera, her own left cheek is screen-right; the screen-right face crop shows freckle/blemish texture only, **not the distinct small scar** called for on the character card.

---

### 1.2 Arjun Dev — reference **profile**

| Field | Value |
| --- | --- |
| Asset ID | `ast_1f319809-cd33-4cbf-bdf0-306d2e1aa4b6` |
| Checklist | `reference_view_v2_simple` |
| Failed item | **`requested_view_match`** |
| Passed item | `character_identity` |

**Reason (Opus):** Image is a **three-quarter** view (~60–70°), not a true **side profile**. Far eye visible past the nose; near cheek and front of face too broad. Perpendicular profile would hide the far eye.

---

### 1.3 Arjun Dev — reference **three_quarter**

| Field | Value |
| --- | --- |
| Asset ID | `ast_829d4081-6ee7-423c-93dd-2750863349d9` |
| Checklist | `reference_view_v2_simple` |
| Failed item | **`requested_view_match`** |
| Passed item | `character_identity` |

**Reason (Opus):** Head turned only **~15–20°** — near-frontal (both eyes almost full, nose centred, far cheek not foreshortened). Does **not** meet the required **30–60°** three-quarter orientation.

---

### 1.4 Kavya Raman — reference **profile**

| Field | Value |
| --- | --- |
| Asset ID | `ast_a1a06b05-368c-438f-908b-bff47b473f31` |
| Checklist | `reference_view_v2_simple` |
| Failed item | **`requested_view_match`** |
| Passed item | `character_identity` |

**Reason (Opus):** Same pattern as Arjun profile: **three-quarter**, not perpendicular profile — both eyes visible, face too open for a true side view.

---

### 1.5 Kavya Raman — reference **three_quarter** (reviewed in batch)

| Field | Value |
| --- | --- |
| Asset ID | `ast_c56c142d-0b6a-44b0-aac9-8a49b9995439` |
| Checklist | `reference_view_v2_simple` |
| Failed item | **`requested_view_match`** |
| Passed item | `character_identity` |

**Reason (Opus):** Only **~15–20°** turn with gaze to the side; reads as **near-frontal** looking aside, not 30–60° three-quarter. Identity passed; Opus noted scar not clearly visible on own-left cheek (blemishes only) but did **not** fail `character_identity` on this image.

**Pattern:** Four of five fails are **`requested_view_match`** (camera angle / view slot). One fail is **Kavya design** missing **scar** on the brief.

Full answer text per asset:  
`outputs/THE_LAST_LETTER/claude-opus-reqc/tll_v2_simple_reqc_live_2026-12-18_prep/live/<assetId>.json`  
and matching `qc-verdict-submissions/qcsub_*` files with `batchId` = live batch.

---

## 2. Checklist rules used in this re-QC

Technical checks (e.g. `image_readable`, `aspect_ratio`, `not_blank`, `no_unwanted_text`, **`no_watermark`**) are evaluated **separately** from Opus semantic items. They gate batch **eligibility** in dry-run prep; Opus packets include technical context but the v2_simple semantic sets below are what the reviewer scores for pass/fail on eligible images.

### 2.1 Character design — `character_design_v2_simple`

Used for **4** reviewed designs (Arjun ×3, Kavya ×1). Two semantic items:

| Item ID | Question | Pass expectation (summary) |
| --- | --- | --- |
| **`design_matches_character_brief`** | Does this design match the World Bible / character card? | Age, presentation, face, skin, eyes, hair, build, and **visible identifying marks** when the angle shows them. Harmless lighting/pose/neutral plate variation is OK. Not exact film palette on a neutral design plate. |
| **`no_major_visual_defects`** | Free of major visual defects? | No corrupt regions, extra limbs/faces, severe anatomy breaks, unreadable face. Minor texture/lighting OK. |

Source: `apps/production/src/qc/character-design-checklist.ts` — `buildCharacterDesignSemanticItems`.

---

### 2.2 Reference views — `reference_view_v2_simple`

Used for **8** reviewed reference-sheet views. Two semantic items (view-specific expected text adjusted per slot — front, profile, three_quarter, back):

| Item ID | Question | Pass expectation (summary) |
| --- | --- | --- |
| **`requested_view_match`** | Correct reference **orientation** for this slot? | **Front:** faces camera. **Profile:** perpendicular side view (far eye hidden). **Three-quarter:** ~30–60°, not straight front or pure profile. **Back:** turned away, hair/shoulders visible. |
| **`character_identity`** | Same person as **approved parent design**? | Silhouette, hair, skin, face where visible for that view; hidden features not required. Parent design reference attached when available. |

Source: `apps/production/src/qc/reference-view-semantic.ts` + view tweaks in `reference-view-checklist.ts`.

---

### 2.3 Expression sets — `v2_simple`

Used for **10** expression images (5 Arjun + 5 Kavya). Two semantic items:

| Item ID | Question | Pass expectation (summary) |
| --- | --- | --- |
| **`character_identity`** | Person matches **approved reference** character? | Name, presentation, face, hair, build vs character card + identity references. Harmless variation OK; do not fail on every micro-mark unless identity is clearly wrong. |
| **`requested_expression_present`** | Assigned **expression** visibly communicated? | Face reads as the assigned expression ID (angry, happy, neutral, sad, surprised). Judge overall emotion — **not** brow angle, tears, mouth micro-detail, or prompt minutiae. |

Reviewer “do not require” list includes: specific brow angles, tears, eye moisture, exact mouth open/closed, facial micro-features from generation prompt.

Source: `apps/production/src/qc/expression-checklist.ts` — `buildExpressionImageChecklist`.

**This batch:** all **10** expressions **passed** both semantic items.

---

## 3. Images missed — technical `no_watermark` (3)

These assets were **not sent to Opus**. Dry-run prep sets `dryRunReady: false` with `blocked_technical_failure` / `no_watermark`.

| Asset ID | Character | Task | Stage / view | Prior QC on asset | Blocker |
| --- | --- | --- | --- | --- | --- |
| `ast_1fec3a06-8271-4556-84d4-f2dfa502a696` | Kavya Raman | `character_design` | design | fail | Technical hard failures: **no_watermark** |
| `ast_071b82de-0812-42e6-b94a-32443c48cb05` | Kavya Raman | `character_design` | design | fail | Technical hard failures: **no_watermark** |
| `ast_251a555c-db75-4bf3-92ce-c37c45712663` | Kavya Raman | `character_reference_sheet` | three_quarter | fail | Technical hard failures: **no_watermark** |

### Technical rule: `no_watermark`

| Field | Definition |
| --- | --- |
| Item | `no_watermark` |
| Expectation | **No high-contrast corner mark** on decoded image pixels |
| Measurement | Corner contrast detector (`technical-v2.ts`); fail when watermark signal present |
| Effect on this batch | **Excluded from Opus** — eligibility gate only; assets and historical QC **not** altered by re-QC |

Note: Kavya has **two** design options and **one** three_quarter reference blocked; a **second** Kavya three_quarter (`ast_c56c142d-…`) **was** reviewed by Opus and failed on **view match**, not watermark.

---

## 4. Pass breakdown by task

| Task | Reviewed | Pass | Fail |
| --- | ---: | ---: | ---: |
| Character design | 4 | 3 | 1 |
| Reference views | 8 | 4 | 4 |
| Expressions | 10 | 10 | 0 |
| **Total eligible** | **22** | **17** | **5** |

---

## 5. Artifacts

| Artifact | Path |
| --- | --- |
| Per-image results + cost | `outputs/THE_LAST_LETTER/claude-opus-reqc/tll_v2_simple_reqc_live_2026-12-18_prep/live/` |
| Batch accounting | `outputs/THE_LAST_LETTER/claude-opus-reqc/tll_v2_simple_reqc_live_2026-12-18_prep/cost-accounting.json` |
| Append-only submissions | `outputs/THE_LAST_LETTER/qc-verdict-submissions/` (`batchId` = live batch) |
| Prior execution notes | `docs/reports/EROS_TLL_22_IMAGE_OPUS_REQC_*.md` |