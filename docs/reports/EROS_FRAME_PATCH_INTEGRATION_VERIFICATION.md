# EROS — FRAME_PATCH integration verification (mocked)

**Test:** `tests/integration/tll-frame-patch-integration.test.ts`

## Preconditions (seeded in test)

1. TLL look-dev bootstrap (both characters, studio-approved refs, expressions, costumes, props, locations, scene key for `SCENE_01`).
2. Approved `storyboard_frame` + `keyframe_first` for `SCENE_01_SH010` (take frame).
3. Fixture row added in-test: `position: "frame_patch"`, `takeFrameAssetId`, `patchInstruction`.

## Verified

| Requirement | Result |
| --- | --- |
| Target take frame selection | Uses `takeFrameAssetId`; rejects missing / non-approved / stale take |
| Patch region / instruction | `buildFramePatchPrompt` + `patchInstruction` in inputs hash |
| Original preservation | Approved take `sha256` bytes unchanged after failed patch |
| Reference delivery | `take_frame` + `storyboard` roles in `referenceAssetIds` |
| Patch generation mock | Provider prompt contains “take frame to patch” |
| QC | Technical + `generic_stills_v1` semantic; failed patch stays `qcStatus: fail` |
| Lineage | `parentAssetId` = storyboard; patch asset id ≠ take id |
| Failed patch handling | Failed asset not studio-required for take replacement |
| Successful registration | Second patch attempt (stale fail + new instruction) produces registrable pass asset |

## QC registry

`frame_patch` → `generic_stills_v1` (same as keyframes). **Recommendation:** dedicated `frame_patch_v2_simple` (see checklist review doc).

## Mocked vs live

| Layer | Mocked | Live |
| --- | --- | --- |
| Image edit | `patternedPng` | Model inpaint / patch recipe |
| Semantic QC | Forced fail then pass paths | Vision reviewer on patch region |
| Studio approve | `/api/decisions` | Production Studio |

**Verdict:** FRAME_PATCH workflow path **PASS** under mocks. Live patch quality unverified here.