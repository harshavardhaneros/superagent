# EROS — Character Design Options QC Checklist Audit

**Project:** THE LAST LETTER (`character_design`)  
**Historical gallery batch (unchanged):** `tll_full_2026-12-17T11-29-08-817Z_96f6fe7b`  
**New checklist version (future QC only):** `character_design_v2_simple`

## Previous checklist (`character_design_v1`)

Source: `src/qc/character-design-checklist.ts` (pre-simplification) and frozen submissions under `outputs/THE_LAST_LETTER/qc-verdict-submissions/qcsub_*_ast_*.json`.

| Item ID | Current checklist question | What it checks | Required evidence | Strictness |
| --- | --- | --- | --- | --- |
| `character_identity` | Intended character design (recognizable identity) | Ethnicity/presentation, face shape, eyes vs character card | Visual match to bible; reference optional | High — separate row from other bible fields |
| `age_general_appearance` | Apparent age and general look | Age band, tattoos, piercars, extra scars, brows | Card “general appearance” facts | Medium — overlaps identity |
| `face_skin_hair_body` | Face, skin, hair, body | Concatenated appearance spec including height cm | Full spec string match | High — height on head-and-shoulders crop |
| `identifying_marks_own_side` | Marks on correct own side | Scar/mark position with screen-side reasoning | Own-side rule | High — can force `not_visible` → fail + `needs_person` |
| `film_style` | Visual style vs style bible | Photorealism, palette, grain, lighting, no logos | Full style bible paragraph | High on neutral design plates (palette drift) |

**Semantic item count:** 5 mandatory (+ shared deterministic technical block: `image_readable`, `aspect_ratio`, `not_blank`, `no_unwanted_text`, `no_watermark`, optional `colour_match`, `format`).

### Unnecessary strict / redundant rules identified

- Duplicate identity decomposition (`character_identity`, `age_general_appearance`, `face_skin_hair_body`) evaluates one bible twice.
- `identifying_marks_own_side` as its own mandatory row on design **options** (before reference lock) often yields `not_visible` and QC uncertainty unrelated to “is this a usable design option?”
- `film_style` mandatory on neutral grey design plates conflicts with stage purpose; cinematic grade belongs later.
- Height / full-body proportions required on head-and-shoulders crops.
- Overall `fail` when all semantic rows pass is common because **technical** `no_watermark` fails (CPU corner contrast) — not shown in legacy gallery UI (fixed in gallery v2).

## Simplified checklist (`character_design_v2_simple`)

| Item ID | Question | What it checks | Evidence | Strictness |
| --- | --- | --- | --- | --- |
| `design_matches_character_brief` | Represents intended character from bible/card? | Identity, age band, hair/skin/face, marks when visible | Card + optional identity refs; honest missing-ref handling | Moderate — merged bible |
| `no_major_visual_defects` | Free of major defects? | Corruption, extra faces/limbs, unusable anatomy | Visible defects only | Moderate — not micro-grade |

**Final semantic item count:** 2. Technical QC unchanged and separate.

### Rationale

- Aligns with expression `v2_simple`: few task-specific semantic rows, observable evidence, no duplicate identity splits.
- Preserves bible fidelity and marks when visible without own-side mandatory failure on ambiguous scars.
- Drops style-bible palette as a semantic fail on neutral design options; watermarks remain technical.

## Implementation

- Builder: `src/qc/character-design-checklist.ts`
- Registry: `src/qc/task-qc-registry.ts` → `CHECKLIST_VERSION_CHARACTER_DESIGN`
- Skills: `plugin/eros/skills/qc-judgement/SKILL.md`, `plugin/eros/skills/character-design/SKILL.md`