# The Last Letter — World Bible & QC Validation Report

**Project:** `THE_LAST_LETTER` (`fixtures/the-last-letter/project.json`)  
**Date:** 2026-12-16  
**Status:** Structured World Bible delivered and validated in-repo. **Paid generation/QC experiment not executed in this agent session** (requires explicit operator approval for `--confirm-paid`).

---

## 1. World Bible structure (canonical contract)

| Layer | Storage | Count |
|-------|---------|--------|
| Project metadata | `projectFixtureSchema` root fields | genre, synopsis, setting, period, 270s runtime |
| Style bible | `filmStyle` | palette, lenses, 3:4 / 16:9, grain, contrast, rules |
| Characters | `characters[]` | `CHAR_KAVYA`, `CHAR_ARJUN` |
| Looks (story-day) | `costumes[]` | `KAVYA_DAY_01`, `ARJUN_DAY_01` |
| Expression bible | `expressions[]` | 5 × 2 canonical defs |
| Props | `props[]` | `PROP_001`–`PROP_003` |
| Locations | `locations[]` | `LOC_001`–`LOC_003` |
| Scenes | `scenes[]` | `SCENE_01`–`SCENE_04` |
| Storyboard | `shots[]` | 4 shots (one per scene) |
| Keyframes | `keyframes[]` | 12 (first / middle / last per shot) |

**Source file:** `fixtures/the-last-letter/project.json`  
**Validator:** `src/look/world-bible.ts` → `validateWorldBible()`  
**CLI:** `npm run eros -- validate-bible --fixture fixtures/the-last-letter/project.json`

---

## 2. Schema mapping (PDF / OpenSpur → this repo)

| User / OpenSpur concept | Implemented field | Notes |
|-------------------------|-------------------|--------|
| Project ID `the_last_letter` | `projectId: "THE_LAST_LETTER"` | Existing regex requires uppercase IDs |
| Character ID `CHAR_KAVYA` | `characters[].code` | |
| Mark stable ID + own-side | `marks[].id`, `marks[].ownSide` | e.g. `MARK_KAVYA_CHEEK_SCAR`, `own-left` cheek |
| Look / story day | `costumes[]` | `hairMakeup`, `sceneCodes`, `continuityNotes` added |
| Expression bible | `expressions[]` | **New** optional array on `ProjectFixture` |
| Prop / location scene linkage | `sceneCodes`, `continuityNotes` | **New** optional fields |
| Style bible | Extended `filmStyle` | palette, `lensSet`, aspect ratios, `rules` |
| Scene purpose / weather | `scenes[].purpose`, `weather` | **New** optional |
| Postgres `world_entities` | Not used | Filesystem fixture + `outputs/` assets (runner design) |

Gaps intentionally **not** modeled yet: floor plans / camera setups as separate tables (OpenSpur `locations_bible`); use `layout[]` + `architecture[]` text facts.

---

## 3. Character records (summary)

### CHAR_KAVYA — Kavya Raman
- 27, 165 cm, female protagonist, medium warm-brown skin, oval face, almond dark-brown eyes, long wavy black hair.
- **MARK_KAVYA_CHEEK_SCAR** — small scar, **own-left** cheek (screen-right when facing camera).
- Personality traits stored in `personality[]`.

### CHAR_ARJUN — Arjun Dev
- 30, 178 cm, warm-brown skin, light stubble, lean athletic build.
- **MARK_ARJUN_UNDER_EYE_MOLE** — small mole, **own-right** below eye.

Character card text for QC (no generation prompt): `characterCardSummary()` in `src/look/character-card.ts`.

---

## 4. Looks (Day 1)

| Code | Character | Garments | Notes |
|------|-----------|----------|--------|
| `KAVYA_DAY_01` | CHAR_KAVYA | maroon kurta, beige trousers, brown sandals | silver earrings; scenes 01–04 |
| `ARJUN_DAY_01` | CHAR_ARJUN | olive shirt rolled sleeves, charcoal trousers | watch own-left; scene 03 |

One look per character per story day enforced by `validateWorldBible()`.

---

## 5. Expression bible

Ten records (neutral, happy, sad, angry, surprised × 2 characters). Each includes facial muscles, eyes, brows, mouth, intensity, `unchanged[]`, `mustNotChange[]`.

Consumed by:
- `requiredExpressions()` (`src/look/brief.ts`)
- `expressionExpectation()` in `buildImageChecklist()` for `expression_set` QC.

**Generation:** not run — expressions require G1 after reference approval.

---

## 6. Props, locations, scenes

See fixture JSON for full continuity strings. Shots bind `characterCodes`, `costumeCodes`, `propCodes`, `locationCode` for storyboard/keyframe QC.

---

## 7. Checklist from Bible (verified)

`buildImageChecklist()` (`src/qc/checklist-v2.ts`) sources facts only from the fixture:

| Asset type | Bible-driven items (examples) |
|------------|-------------------------------|
| `character_design` | identity, marks, age, skin, hair, `film_style`, `story_day_look` (N/A on portrait) |
| `character_reference_sheet` | view-adjusted identity/mark rules; back view skips facial mark |
| `expression_set` | expression bible text when `expressions[]` present |
| `prop_reference` | prop card + continuity |
| `location_design` / `scene_key` | location + scene lighting/palette |
| `storyboard_frame` | shot composition, props, eyeline |

**Sample (CHAR_KAVYA design, offline):** 16 checklist rows — technical + identity + `film_style` + `view_consistency` (single portrait: not checkable) + `story_day_look` (not checkable).

Unit tests: `tests/unit/the-last-letter-world-bible.test.ts` (6 cases).

---

## 8. Example independent QC packet (character design portrait)

When `createWorkflowVisionReviewer` runs (authorized live workflow):

1. **Text:** Packet id, target asset id, character card from Bible, checklist JSON (`checkable` / `mustPass` / `expected` only).
2. **Image 1:** `target` — design portrait full frame (label before bytes).
3. **Optional references:** approved parent identity images with role labels.
4. **Crops:** eyebrow/face crops when applicable for mark-side items.
5. **Excluded:** generation prompt/recipe text (`assertPromptAbsent`).
6. **Reviewer:** `qc-reviewer` → `gemini-3.1-pro-preview`, JSON schema `checks[]` with evidence.

Validation: `validateIndependentVerdict()` — visual `not_visible` requires occlusion/framing evidence; placeholders and execution errors do not masquerade as visual pass.

---

## 9. Raw Gemini & validated QC (this session)

| Item | Status |
|------|--------|
| Nano Banana 3 design × 6 | **Not run** (paid script blocked pending operator approval) |
| Gemini 3.1 Pro per image | **Not run** |
| Raw JSON artifacts | **None** in `outputs/THE_LAST_LETTER/` yet |

**Operator command** (after approving spend):

```bash
export EROS_DEVELOPMENT_MODE=true
export NANO_BANANA_ALLOW_PAID=true
node --experimental-strip-types scripts/the-last-letter-design-phase.ts --confirm-paid
```

Or per-character via `npm run eros -- character ...` (see `fixtures/the-last-letter/README.md`).

---

## 10. Generated image inventory

| Asset | Status |
|-------|--------|
| Kavya design × 3 | Pending live run |
| Arjun design × 3 | Pending live run |
| Reference views | Blocked until Studio design selection |
| Expressions / costumes / props / locations / scenes | Staged workflows; not auto-started |

---

## 11. Human Studio selections

None yet. QC pass ≠ Studio approval. Design recommendation from pipeline is advisory only.

---

## 12. Provider cost accounting

- **Ledger path:** `outputs/THE_LAST_LETTER/provider_calls.json` (created on first reserved call).
- **Development policy:** `EROS_DEVELOPMENT_MODE=true` → `ledgerPolicy()` uses `EROS_DEV_MAX_CALLS` (default 200) and `EROS_DEV_BUDGET_USD` (default 50 USD) for project `THE_LAST_LETTER` only.
- Standard projects unchanged.
- Reconciliation fields: `costStatus`, usage modalities, `needs_reconcile` — existing `ProviderCallBook` behaviour.

---

## 13. QC failures / repairs

N/A until images exist. Repair ladder: `src/qc/repair.ts` → `needs_person` without auto-retry on lost responses.

---

## 14. Tests & typecheck

| Check | Result |
|-------|--------|
| `npm run typecheck` | Pass |
| `npm test` | **195/195** pass (includes `the-last-letter-world-bible.test.ts`) |
| `validate-bible` CLI | `valid: true` |

---

## 15. Remaining blockers

1. **Execute design phase** with operator-approved `--confirm-paid` and inspect Studio + QC evidence per image.
2. **Studio-select** one Kavya and one Arjun design before `reference-sheet` generation.
3. **G1** — four reference views + Studio approvals before expressions.
4. **PDF line audit** — optional `pdftotext` for formal compliance crosswalk (same as Aarav QC report).
5. **Reference-view QC** for Kavya **own-left** cheek scar — ensure front/¾ profile instructions distinguish own-side vs screen-side (reuse Aarav QC layer patterns).

---

## 16. Files added/changed (implementation)

| Path | Purpose |
|------|---------|
| `fixtures/the-last-letter/project.json` | Full World Bible |
| `fixtures/the-last-letter/README.md` | Operator guide |
| `src/schemas.ts` | Optional Bible fields + `expressions[]` |
| `src/look/world-bible.ts` | Structural validation |
| `src/look/brief.ts`, `character-card.ts` | Bible → expressions / QC card |
| `src/qc/checklist-v2.ts` | Style bible item; design vs sheet split; prop by shot |
| `src/config.ts` | `ledgerPolicy()` development caps |
| `src/cli/main.ts` | `validate-bible` command |
| `src/review/server.ts` | `/the-last-letter` Studio route |
| `scripts/the-last-letter-design-phase.ts` | Stage-1 batch designs |
| `tests/unit/the-last-letter-world-bible.test.ts` | Regression tests |

---

*Structured Bible: **verified**. Mock/provider outputs: **none** until live run. Human decisions: **none**.*