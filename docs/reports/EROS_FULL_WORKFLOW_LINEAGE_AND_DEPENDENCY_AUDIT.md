# EROS — Lineage and dependency audit

## Mechanisms

| Mechanism | Module | Behavior |
| --- | --- | --- |
| Stale propagation | `invalidateDependents` / `store.invalidateDependentsOf` | Reference closure marks dependents `lineage: stale` |
| Dangling refs | `danglingReferenceIds` | Flags assets pointing at missing ids |
| Inputs dedup | `inputsHash` + `findGenerated` / `findReusable` | Reuse when hash + refs still `current` |
| Approval binding | `approval.approvedSha256` | Studio approval invalidated on byte change |

## Dependency graph (approved path)

```text
character_design (approved identity)
    └── character_reference_sheet × 4 views (parentAssetId → design)
            └── expression_set × N (referenceAssetIds → sheets)
            └── costume_reference (identity + optional refs)
                    └── prop_reference (costumeReady gate)
                            └── location_design
                                    └── scene_key (location + scene bible)
                                            └── storyboard_frame (scene_key + shot)
                                                    └── keyframe_first | middle | last | frame_patch
```

**Element bundle (read-only):** design + 4 views after G1 — `requestElementSources` / `prepareElementSources`.

## Per-transition checks

| From → To | Required inputs | Verified by |
| --- | --- | --- |
| Design → Sheet | `identityAssetId`, Studio/script policy, not stale | `sheetStartBlock`, integration |
| Sheet → Expressions | 4 views, G1 policy, `referenceLibraryReady` | `advancePipeline`, Meera/TLL tests |
| Costume → Props | `costumeReady` | `deliverables.ts` |
| Scene → Storyboard | Approved scene key + shot list | `runStoryboardFrames` |
| Storyboard → Keyframe | QC-passed board asset | `runKeyframeFrames` |

## Invalidation

- **Verified:** Stale design → `selectedDesign` undefined; refs marked stale (`last-letter-pre-generation-verification.test.ts`).
- **Policy:** Regeneration with new parent does not auto-delete old assets; stale marking prevents gate qualification.

## Storage layout (working files — not Asset Manager)

```text
outputs/{projectId}/
  manifest.json
  assets/{assetId}/image.png, prompt.txt, metadata.json, qc.json
  g1.json (optional)
  provider_calls.json
  gallery.html
```

No `gcs_path` or upload API in this repository.