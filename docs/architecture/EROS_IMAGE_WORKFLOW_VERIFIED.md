# EROS image workflow — verified implementation map

**Audit date:** 2026-12-18  
**Scope:** Code paths in `apps/production/src/` (root `src/` symlink) + `plugin/eros/` + `packages/contracts/` (no paid runs). Post-migration verification: **354/354** tests, `npm run reqc:dry` for TLL v2_simple packet prep.  
**Full reports:** `docs/reports/EROS_FULL_IMAGE_WORKFLOW_*.md`

```mermaid
flowchart TB
  subgraph inputs [Inputs]
    WB[World Bible fixture]
    CLI[npm run eros / Studio :4173]
  end

  subgraph s1 [Stage 1 — Character design]
    CD[runCharacterDesign]
    CD --> T1[technical-v2]
    CD --> S1[character_design_v2_simple]
  end

  subgraph gate_d [Selection gate]
    SD[selectedDesign / Studio approve]
    SD -->|g1_only| SD2[QC pass may suffice]
    SD -->|per_asset| SD3[Studio approval required]
  end

  subgraph s2 [Stage 2 — Reference views]
    RS[runReferenceSheet 4 views]
    RS --> S2[reference_view_v2_simple]
  end

  subgraph g1 [Human G1 — not auto]
    G1[g1.json / referenceLibraryReady]
  end

  subgraph s3 [Stage 3 — Expressions]
    EX[runExpressions]
    EX --> S3[v2_simple 2 items]
  end

  subgraph s4plus [Stages 4–10 — deliverables.ts]
    CO[runCostumeReference]
    PR[runPropReferences]
    LO[runLocationDesigns]
    SK[runSceneKeys]
    SB[runStoryboardFrames]
    KF[runKeyframeFrames incl. frame_patch]
    CO --> CV[costume_v1]
    PR --> PV[prop_v1]
    LO --> LV[location_v1]
    SK --> SV[scene_key_v1]
    SB --> GV[generic_stills_v1]
    KF --> GV
  end

  subgraph qc_fail [QC fail / needs_person]
    REP[repair ladder capped]
    BLOCK[advancePipeline blocked]
  end

  subgraph handoff [Handoff]
    FS[FileAssetStore outputs/]
    GAL[gallery.html manifest]
    AM[Asset Manager — not implemented]
  end

  WB --> CD
  CLI --> SD
  CD --> SD
  SD --> RS
  RS --> G1
  G1 --> EX
  EX --> CO
  CO --> PR --> LO --> SK --> SB --> KF
  S1 & S2 & S3 & CV & PV & LV & SV & GV -->|fail| REP
  REP --> BLOCK
  KF --> FS --> GAL
  GAL -.->|future| AM
```

**Legend:** Solid arrows are implemented code paths. Dashed = documented gap. `advancePipeline` chains stages 4–10 only when `continuePastExpressions: true`.