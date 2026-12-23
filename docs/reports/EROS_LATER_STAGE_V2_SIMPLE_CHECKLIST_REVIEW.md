# EROS — Later-stage QC vs `v2_simple` (recommendation only)

**Production checklist versions unchanged.** Tests: `tests/integration/tll-later-stage-checklist-alignment.test.ts`.

## Philosophy comparison

| Family | Semantic density | Typical `mustPass` rows | Reference strategy |
| --- | --- | --- | --- |
| `v2_simple` (design / ref / expr) | Low (2–4 checkable semantics + technical) | Only visible, judgeable facts | Approved identity refs when required |
| `*_v1` (costume / prop / location / scene_key) | Medium (3–6 semantics + technical) | Bible text + continuity | Optional refs; gaps → `checkable: false` |
| `generic_stills_v1` (storyboard / keyframe / patch) | High (10 composition/continuity rows) | Shot card fields + refs when attached | Scene / identity / prop refs when approved |

## Per-checklist review

### `costume_v1`

| Item | Assessment |
| --- | --- |
| **Observable** | `costume_story_day`, `costume_fabric_colour_garments`, `costume_character_identity` — all bible-driven. |
| **Duplicates** | Story day vs fabric rows overlap somewhat; acceptable for continuity vs identity split. |
| **Strictness** | Reasonable; aligns with v2_simple density. |
| **Unavailable refs** | Identity row correctly sets `unavailableReason` when no identity refs. |
| **Not judgeable from image** | None when bible text is populated. |
| **Missing** | None critical vs assignment. |

**Recommendation:** Keep `costume_v1`. Optional future `costume_v2_simple`: 2 rows — *correct character + identity* and *story-day garment read*.

### `prop_v1`

| Item | Assessment |
| --- | --- |
| **Observable** | Object design + shape/material; scale row optional via `prop_scale_cues`. |
| **Duplicates** | Minimal. |
| **Strictness** | Scale row `mustPass: false` when no scale cue — good v2_simple-style N/A. |
| **Unavailable refs** | N/A rows use `checkable: false`. |
| **Not judgeable** | None when prop card is filled. |
| **Missing** | None. |

**Recommendation:** Keep `prop_v1`. Optional `prop_v2_simple`: *object matches card* + *scale cue if required*.

### `location_v1`

| Item | Assessment |
| --- | --- |
| **Observable** | Layout, time/light (when scene linked), palette. |
| **Duplicates** | Overlap with `scene_key_v1` lighting rows — intentional cross-stage continuity. |
| **Strictness** | **High risk:** `location_layout` is `mustPass: true` with `checkable: false` when no location reference exists → **mandatory QC gap fail** on first `location_design`. |
| **Unavailable refs** | Scene lighting row depends on `sceneIds`. |
| **Not judgeable** | Palette without refs is weakly checkable. |
| **Missing** | First-pass location needs either relaxed `mustPass` or a dedicated “establishing” mode. |

**Recommendation (proposed `location_v2_simple`):**

1. `location_establishing_match` — layout/name matches location card (`checkable` when bible non-blank; **no ref required**).
2. `location_no_major_defects` — technical/readability companion (mirror design v2_simple).

Defer scene lighting on pure `location_design` to `scene_key_v1`.

### `scene_key_v1`

| Item | Assessment |
| --- | --- |
| **Observable** | Location, time/light, palette, optional character/prop presence. |
| **Duplicates** | Lighting/palette overlap with `location_v1`. |
| **Strictness** | Shot-conditioned rows (`scene_key_character_presence`) — good. |
| **Unavailable refs** | Palette row when no scene ref — `unavailableReason` set. |
| **Not judgeable** | Low when shot metadata absent. |
| **Missing** | None. |

**Recommendation:** Keep for now; optional `scene_key_v2_simple` with 3 rows: *location*, *time/light*, *required presence (if shot says so)*.

### `generic_stills_v1` (storyboard / keyframe / `frame_patch`)

| Item | Assessment |
| --- | --- |
| **Observable** | Full shot card decomposition (composition, screen side, eyeline, props, scene continuity). |
| **Duplicates** | Overlaps `scene_key_v1` on lighting/continuity. |
| **Strictness** | **Higher than v2_simple** — many composition must-passes per frame. |
| **Unavailable refs** | Prop/scene rows gate on approved refs. |
| **Not judgeable** | Reduced when shot card fields blank (`checkable: false` helps but many rows stay checkable). |
| **Missing** | **Patch-specific** checks (`requested_change_only`, `composition_match` in recipe) not in semantic checklist. |

**Recommendations (do not register yet):**

- `storyboard_v2_simple` — composition + required props/characters visible.
- `keyframe_v2_simple` — matches approved storyboard + scene continuity.
- `frame_patch_v2_simple` — patch only in named region; take frame identity preserved (distinct from generic stills).

## Action

1. Ship recommendations above as a design doc before any registry version bump.
2. Add registry entries + tests when product approves simplified versions.
3. Until then, integration tests document `location_v1` first-pass fail and use temp-store synthetic pass only where needed for pipeline verification.