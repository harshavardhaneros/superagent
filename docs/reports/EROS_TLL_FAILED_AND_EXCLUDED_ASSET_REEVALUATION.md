# TLL v2_simple — proposed re-evaluation (no batch mutation)

**Immutable batch:** `tll_v2_simple_reqc_live_2026-12-18_prep`  
**Method:** Visual inspection of stored PNGs, dry manifest metadata, live Opus JSON, corrected v2 watermark + reviewer instructions. **No new Opus calls.**

## Reference-view failures

### `ast_1f319809…` — Arjun, requested **profile**

| | |
| --- | --- |
| Original | `requested_view_match` **fail** (three-quarter ~60–70°, far eye visible) |
| Corrected logic | Profile requires near-perpendicular silhouette; far eye visibility is **strong** evidence but must be weighed with nose/cheek planes |
| New assessment | **Fail still correct** — image reads three-quarter, not profile |
| Action | Targeted regen toward true profile, or accept as studio judgement if borderline (not met here) |

### `ast_a1a06b05…` — Kavya, requested **profile**

| | |
| --- | --- |
| Original | **fail** — three-quarter, both eyes visible |
| New assessment | **Fail still correct** |
| Action | Same as above |

### `ast_829d4081…` — Arjun, requested **three_quarter**

| | |
| --- | --- |
| Original | **fail** — too frontal (~15–20°) |
| New assessment | **Fail still correct** — shallow yaw, near-front |
| Action | Regen with stronger head turn; not `needs_person` |

### `ast_c56c142d…` — Kavya, requested **three_quarter**

| | |
| --- | --- |
| Original | **fail** — near-frontal, gaze aside |
| Independent read | Moderate yaw (~30–45°); **borderline** three_quarter |
| New assessment | **Uncertain** — Opus may have under-counted yaw; revised skill → **`not_visible` / `needs_person`** preferable to 0.8-confidence fail |
| Action | Human review or second Opus pass with new skill before regen spend |

## Design failure (scar)

### `ast_0c19519e…` — Kavya **character_design**

| | |
| --- | --- |
| Original | `design_matches_character_brief` **fail** — no distinct scar on own-left (screen-right) |
| Visual | Frontal design; only subtle blemish texture on cheeks, **no clear linear scar** on own-left |
| New assessment | **Fail likely correct** at confidence 0.7 (could be `needs_person` if bible scar is intentionally subtle) |
| Action | Confirm bible scar prominence with creative lead; compare to `ast_c56c142d…` (3q) where a more distinct scar appears |

## Watermark exclusions (technical gate)

| Asset | Original | v2 detector | New assessment |
| --- | --- | --- | --- |
| `ast_1fec3a06…` | excluded `no_watermark` | **pass** | **False positive** — hair/shirt corner texture |
| `ast_071b82de…` | excluded | **pass** | **False positive** |
| `ast_251a555c…` | excluded | **pass** | **False positive** |

**Recommended action:** New technical-only re-measure under v2; then eligible for Opus in a **new** batch id if desired.

## Integrity confirmation

- Original QC submissions, token costs, G1 hash, dashboards (**4173 / 4183 / 4210**), and Cloudflare tunnel config: **unchanged**.
- This document is **proposed** reassessment only.