# Aarav reference views — Gemini 3.1 Pro vision QC failure analysis

**Date:** 2026-12-15  
**Project:** `AARAV_DEMO` (`/devwork/harsha/super_agent`)  
**Authoritative vision run:** `outputs/AARAV_DEMO/qc-vision-reference-gemini-3.1-pro-2026-12-15.json`  
**Model:** `gemini-3.1-pro-preview` (verified `modelVersion` on all four calls)  
**Measured batch cost:** ~**$0.0882** added (~$0.251 cumulative in script accumulator; design `qc-spend.json` unchanged)

**Preservation:** No asset bytes, `prompt.txt`, hashes, `assets/*/qc.json`, approvals, or historical design QC were modified in this analysis.

**Parent design:** `ast_b7ade2f3-1067-4cbe-90f0-2dec34b4c48a` — Studio-approved, stored QC **pass**, `mark_side` **pass** (3.5-flash design QC).

| View | Asset ID | SHA-256 (image) | Stored `qc.json` | Supplemental 3.1 Pro verdict | `workflowState` (3.1 Pro) |
| --- | --- | --- | --- | --- | --- |
| Front | `ast_cfa448a7-5ebc-43b8-929e-6187ca3cf4ae` | `e24f14b1…911b40` | fail (placeholder, no vision) | **fail** | `needs_person` |
| Three-quarter | `ast_a81bb496-217f-48e4-ba7d-25d8f782de37` | `20d02fff…209da7` | fail (placeholder) | **fail** | `clear` |
| Profile | `ast_5ee95253-0ceb-4a06-a6be-cdb02222b616` | `0a458164…22de25` | fail (placeholder) | **fail** | `needs_person` |
| Back | `ast_ff249c94-b27c-41d7-a69f-ce50e835fa84` | `98868392…3ec8a5` | fail (placeholder) | **pass** | `clear` |

Raw reviewer JSON: `outputs/AARAV_DEMO/qc-vision-raw-reference-3.1-pro/<assetId>.json`.

---

## 1. Complete per-view QC evidence (3.1 Pro)

Legend: **mustPass** / **checkable** come from `buildImageChecklist` + `adjustReferenceViewChecks`. Answers and evidence come from Gemini structured `checks[]` merged with deterministic technical answers in `assessStoredImage`. **Overall verdict is derived** from `verdictFrom` (`mustPass` + `not_visible` ⇒ fail; `mustPass` + `fail` ⇒ fail).

### Front — `ast_cfa448a7-…` (latency 13.8s, ~$0.0225)

| Item | mustPass | checkable | Answer | Evidence (reviewer) |
| --- | ---: | ---: | --- | --- |
| image_readable | yes | yes | pass | Image decodes successfully. |
| aspect_ratio | yes | yes | pass | Aspect ratio matches. |
| not_blank | yes | yes | pass | Image has sufficient contrast. |
| no_unwanted_text | yes | yes | pass | No text detected. |
| no_watermark | yes | yes | pass | No watermark detected. |
| colour_match | no | no | — | No scene key attached (not evaluated). |
| identity_matches_reference | yes | yes | pass | Subject matches the reference image. |
| age_appearance | yes | yes | pass | Subject appears to be around 29 years old. |
| **body_proportions** | **yes** | yes | **not_visible** | **Only head and shoulders are visible.** |
| skin_tone | yes | yes | pass | Subject has medium warm brown skin. |
| eye_colour | yes | yes | pass | Subject has deep-brown eyes. |
| hair_style | yes | yes | pass | Short textured black hair with a natural side part. |
| mark_side | yes | yes | **pass** | Inspected screen-left and screen-right crops. A small scar is visible on the screen-left eyebrow (character's own-right). |
| view_consistency | no | no | — | Per-item QC only; missing approved view set on parent ref (expected for single-view packet). |

**Supplemental overall:** fail (`needs_person`).

### Three-quarter — `ast_a81bb496-…` (latency 10.7s, ~$0.0222)

| Item | mustPass | checkable | Answer | Evidence (reviewer) |
| --- | ---: | ---: | --- | --- |
| image_readable | yes | yes | pass | Image decodes successfully. |
| aspect_ratio | yes | yes | pass | Aspect ratio looks standard. |
| not_blank | yes | yes | pass | Image has sufficient variation. |
| no_unwanted_text | yes | yes | pass | No text detected. |
| no_watermark | yes | yes | pass | No watermark found. |
| colour_match | no | no | — | Not evaluated. |
| identity_matches_reference | yes | yes | pass | Facial features match the reference Indian man. |
| age_appearance | yes | yes | pass | Subject appears to be around 29 years old. |
| body_proportions | yes | yes | pass | Build is lean athletic. |
| skin_tone | yes | yes | pass | Skin tone is medium warm brown. |
| eye_colour | yes | yes | pass | Eyes are deep-brown with thick natural eyebrows. |
| hair_style | yes | yes | pass | Hair is short, textured, and black. |
| **mark_side** | **yes** | yes | **fail** | **No subtle scar is visible on the screen-left (own-right) eyebrow in the provided crops.** |
| view_consistency | no | no | — | Not evaluated on this packet. |

**Supplemental overall:** fail (`clear` — no unresolved `not_visible` on mandatory items).

### Profile — `ast_5ee95253-…` (latency 11.8s, ~$0.0228)

| Item | mustPass | checkable | Answer | Evidence (reviewer) |
| --- | ---: | ---: | --- | --- |
| image_readable | yes | yes | pass | Image decodes successfully. |
| aspect_ratio | yes | yes | pass | Image is vertical portrait format. |
| not_blank | yes | yes | pass | Image has sufficient luminance variance. |
| no_unwanted_text | yes | yes | pass | No text visible in the image. |
| no_watermark | yes | yes | pass | No watermark visible. |
| colour_match | no | no | — | Not evaluated. |
| identity_matches_reference | yes | yes | pass | Matches requested Indian man; softly angular face; thick natural eyebrows. |
| age_appearance | yes | yes | pass | Subject appears to be in his late twenties. |
| **body_proportions** | **yes** | yes | **not_visible** | **Head and shoulders shot; body proportions cannot be determined.** |
| skin_tone | yes | yes | pass | Medium warm brown skin tone is visible. |
| eye_colour | yes | yes | pass | Deep-brown eyes are visible. |
| hair_style | yes | yes | pass | Short textured black hair is visible. |
| **mark_side** | **yes** | yes | **fail** | **A scar is visible on the screen-left eyebrow in the crop images. However, the target image is a profile view facing screen-right, showing the own-left side of the face. The scar is not visible in this view.** |
| view_consistency | no | no | — | Not evaluated on this packet. |

**Supplemental overall:** fail (`needs_person`).

### Back — `ast_ff249c94-…` (latency 11.3s, ~$0.0208)

| Item | mustPass | checkable | Answer | Evidence (reviewer) |
| --- | ---: | ---: | --- | --- |
| image_readable | yes | yes | pass | Image decodes successfully. |
| aspect_ratio | yes | yes | pass | Image is 768x1024. |
| not_blank | yes | yes | pass | Person's head and shoulders from behind. |
| no_unwanted_text | yes | yes | pass | No text visible. |
| no_watermark | yes | yes | pass | No watermarks in corners. |
| colour_match | no | no | — | Not evaluated. |
| identity_matches_reference | yes | yes | pass | Hair, shoulders, and build from behind match the reference. |
| age_appearance | no | **no** | — | Back view: face not visible (checklist omits). |
| body_proportions | yes | yes | pass | Lean athletic build visible from shoulders and neck. |
| skin_tone | yes | yes | pass | Neck and ears show medium warm brown skin. |
| eye_colour | no | **no** | — | Back view: face not visible. |
| hair_style | yes | yes | pass | Short textured black hair from the back. |
| mark_side | no | **no** | — | Back view: face not visible. |
| view_consistency | no | no | — | Not evaluated on this packet. |

**Supplemental overall:** **pass** (`clear`). **No concrete evidence defect** found; keep this asset.

---

## 2. Per-view analysis

### Front — why `mark_side` passed but overall failed

- **Only mandatory failure driver:** `body_proportions` = **`not_visible`** with mustPass **true**.
- **`mark_side` is not involved** in the supplemental fail. Identity, age, skin, eyes, hair, and technical checks all **pass**.
- **Root cause:** Head-and-shoulders framing does not show full height (~178 cm). The reviewer correctly refused to certify full-body build but used `not_visible`. Under `verdictFrom`, **`mustPass` + `not_visible` ⇒ fail** and **`workflowState` ⇒ `needs_person`** — by design (`not_visible` is not a pass).
- **Visual note:** Front PNG shows a subtle notch on the **own-right** (screen-left) eyebrow, consistent with `mark_side` pass and the approved design.

### Three-quarter — scar and identity

- **Single mandatory fail:** `mark_side` **fail** — reviewer states **no certifiable scar** on screen-left / own-right eyebrow in face crops.
- **All other identity and technical items pass**, including `identity_matches_reference` and `body_proportions` (“lean athletic” from shoulders).
- **Scar assessment:**
  - **Reviewer:** absent / not certifiable at required side (confidence 0.95).
  - **Independent visual read of the stored PNG:** a small vertical gap in the **viewer-left (own-right) eyebrow** appears present at three-quarter angle (similar to front), but subtler than front-on.
- **Classification:** **`mark_side` fail** is either **(a) reviewer uncertainty / crop sensitivity** (scar subtle in half-face crops) or **(b) generation inconsistency** (scar weaker than front). **Not** obscured by hair in the full image; **not** a checklist omission.
- **Facial identity:** reviewer **pass** on `identity_matches_reference`; no separate identity fail.

### Profile — observable checks only

- **Mandatory fails (two):**
  1. **`body_proportions` not_visible** — same head-and-shoulders limitation as front.
  2. **`mark_side` fail** — reviewer claims profile faces **screen-right** with **own-left** cheek visible, so own-right brow scar **not in frame**; yet cites scar on **screen-left** in crops (internal tension in the same evidence string).
- **Visual note:** Stored profile PNG shows the subject facing **screen-right** with **right ear and right eyebrow** visible; a **notch on the right eyebrow** is visible in the full image — consistent with **own-right** mark, not an absent scar.
- **Classification:**
  - `body_proportions`: **unobservable check** for full build (same as front) — policy issue, not necessarily a bad image.
  - `mark_side`: likely **reviewer uncertainty / orientation reasoning error** (used **fail** where **`not_visible`** or **pass on visible own-right brow** is more appropriate). **Not** a demand for frontal-only observation on other items (age, eyes, hair, identity all appropriately judged from profile).

### Back — preserve passing supplemental result

- Supplemental QC **pass** with correct checklist behaviour (face-only items **not checkable**, `mark_side` not required).
- Stored `assets/.../qc.json` remains **placeholder fail** from the no-vision persist path — **intentionally unchanged**.
- **No re-evaluation recommended** unless promoting supplemental results through an authorized QC promotion workflow.

---

## 3. Checklist correctness validation

| Rule | Status | Notes |
| --- | --- | --- |
| Face-only checks not mandatory when face not visible | **OK for back** | `adjustReferenceViewChecks` sets `mark_side`, `eye_colour`, `age_appearance` to checkable=false, mustPass=false on back. |
| `mark_side` only when eyebrow observable | **Partial gap on profile** | Profile keeps `mark_side` mustPass=true with no rule to answer `not_visible` when the required own-right brow is out of frame. Reviewer used **fail** instead of `not_visible`. |
| `not_visible` is not a pass | **OK** | Front/profile fail on `body_proportions` not_visible confirms policy. |
| Missing evidence does not silently pass | **OK** | Placeholder `qc.json` uses not_visible + fail; with vision connected, unanswered checkable items would fail validation. |
| View-specific requirements | **OK for back**; **gap for H&S build** | Back identity wording matches rear visibility. **Front/profile:** same `body_proportions` mustPass=true as full-body brief, but framing is head-and-shoulders only — reviewer inconsistent (3/4 **pass** from shoulders, front/profile **not_visible**). |
| Mandatory identity not weakened | **OK** | No recommendation to disable `mark_side` or lower mustPass globally. |

**`view_consistency`:** On each per-view packet, `checkable=false` because the parent reference is a single **design** asset, not four approved views — expected; does not explain per-view fails.

---

## 4. Root cause summary (failed checklist items only)

| View | Item | Root cause class | Explanation |
| --- | --- | --- | --- |
| Front | body_proportions | **Unobservable check** (+ checklist/framing mismatch) | Full “lean athletic, ~178 cm” not visible in H&S; reviewer not_visible ⇒ mandatory fail. |
| Three-quarter | mark_side | **Reviewer uncertainty** and/or **generation inconsistency** | Only fail; scar may be present but too subtle in crops; conflicts with front pass and casual PNG inspection. |
| Profile | body_proportions | **Unobservable check** (same as front) | H&S framing. |
| Profile | mark_side | **Reviewer uncertainty** / **checklist applicability** | Likely wrong facing/side reasoning; visible own-right brow in PNG; should be pass or not_visible, not fail for “wrong side absent.” |

---

## 5. Minimal correction plan (no execution in this task)

### Front — `ast_cfa448a7-…`

| Action | Rationale |
| --- | --- |
| **Keep image** | Identity, scar side, and technical quality are good under 3.1 Pro. |
| **Minimal pipeline fix (preferred over regen):** Clarify `body_proportions` for reference-sheet **head-and-shoulders** views — e.g. extend `adjustReferenceViewChecks` or reviewer instruction so **shoulder/neck build** may **pass** when it matches “lean athletic” (as three-quarter already did), **without** weakening mark or identity rules. |
| **Alternative:** **Human review** to accept shoulder-level build read and document exception (still requires QC promotion to update stored verdict). |
| **Regenerate front** | **Not required** for scar or identity based on current evidence. |

### Three-quarter — `ast_a81bb496-…`

| Action | Rationale |
| --- | --- |
| **Human review** | Compare eyebrow scar to front PNG; decide if scar is production-acceptable. |
| If human confirms scar **present**: **Re-run vision QC only** on this asset (~**$0.022**); optional prompt tweak emphasizing subtle scar in 3/4 crops. **Keep image.** |
| If human confirms scar **absent/wrong**: **Regenerate only three-quarter** view (paid image gen — **separate authorization**); stronger scar wording in recipe, not weaker QC. |

### Profile — `ast_5ee95253-…`

| Action | Rationale |
| --- | --- |
| **Keep image** pending human confirmation | PNG suggests own-right brow scar visible; fail likely reviewer/orientation. |
| **Minimal pipeline fix:** Profile-specific `mark_side` guidance — if required own-right eyebrow is **not in frame**, answer **`not_visible`** (not fail); if visible, certify side. Align with `mark-evidence.ts` angle language. |
| **Same `body_proportions` fix as front** (shoulder-level pass or scoped not_visible policy). |
| **Re-run vision QC** after prompt/checklist tweaks (~**$0.022** per attempt). |
| **Regenerate profile** | Only if human judges scar actually missing on the visible brow (not supported by current PNG read). |

### Back — `ast_ff249c94-…`

| Action | Rationale |
| --- | --- |
| **Keep image** | Supplemental **pass**; no evidence defect. |
| **Promote supplemental QC** to stored records only via explicit, versioned promotion workflow (not done here). |

### What we are **not** doing now

- No paid **image generation** or editing.
- No rewrite of `assets/*/qc.json`, prompts, hashes, or approvals.
- No expressions or costume generation.

---

## 6. Cost and authorization

| Step | Est. cost (USD) | Authorization |
| --- | ---: | --- |
| This analysis | $0 | — |
| Re-vision QC one view (`gemini-3.1-pro-preview`) | ~0.021–0.023 | `--confirm-paid-vision` + pilot cap headroom (~$1.65+ before cap at last run) |
| Re-vision QC three views (front, 3/4, profile) after fixes | ~0.065–0.070 | Same |
| Regenerate single reference view (Nano Banana 3) | (generation tariff; not quoted here) | Separate generation budget / user approval |

**No paid calls** were made for this report.

---

## 7. G1 and workflow blocking

| Gate | State |
| --- | --- |
| **`g1.json`** | **Absent** — not recorded. |
| **Stored per-view QC** | All four views **`qcStatus: fail`** on manifest; reference `qc.json` files are **placeholder** (semantic unavailable at persist time). |
| **`qcQualifies` / `referenceLibraryReady`** | **Blocked** — requires stored **pass** on each view with no mandatory fail/not_visible and Studio approval on each view. |
| **Supplemental 3.1 Pro** | Only **back** would qualify as vision **pass** if promoted; **front / 3/4 / profile** still fail under current rules. |

**Conclusion: G1 remains blocked.** Even after promoting back-only pass, front, three-quarter, and profile must reach stored vision **pass** (and Studio approval on all four) before `recordStudioG1IfReady` can apply.

---

## 8. Historical vs supplemental records

| Record | Role |
| --- | --- |
| `outputs/AARAV_DEMO/assets/*/qc.json` | Historical placeholder — **not** 3.1 Pro results |
| `outputs/AARAV_DEMO/qc-evaluations/*.json` | `semanticAvailable: false` — matches placeholder era |
| `outputs/AARAV_DEMO/qc-vision-reference-gemini-3.1-pro-2026-12-15.json` | Supplemental authoritative vision audit for planning |

---

## 9. Recommended implementation order (when authorized)

1. **Checklist / reviewer text** — head-and-shoulders `body_proportions`; profile `mark_side` `not_visible` when brow not in frame (no weakening of mustPass on front or 3/4 when brow is visible).
2. **Human review** — three-quarter scar vs front (single decision).
3. **Optional re-vision QC** — targeted assets only (~$0.022 each).
4. **QC promotion** — if results pass, write new evaluation rows deliberately (still preserves old files in git history).
5. **Regenerate** — **only** three-quarter (or profile if human rejects) if vision + human agree scar is truly missing.

Expressions and costume generation remain **out of scope** until G1 prerequisites are met.