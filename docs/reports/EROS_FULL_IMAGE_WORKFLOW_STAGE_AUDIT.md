# EROS — Full image workflow stage audit

**Date:** 2026-12-18  
**Method:** Source trace (`src/workflows/*`, `src/cli/main.ts`, `plugin/eros/commands/*`) + mock integration tests — **no generation**

## Entry points

| Entry | Path |
| --- | --- |
| CLI | `src/cli/main.ts` — `character`, `reference`, `expressions`, `costume`, `prop`, `location`, `scene`, `storyboard`, `keyframes`, `advance`, `review` |
| Studio | `src/review/server.ts` — decisions, stage actions → `advancePipeline` |
| Lookdev tools | `src/tools/lookdev.ts` — local stand-in for future MCP `request_*` |
| Coordinator | `routeDeliverable` in `run.ts` |

## Stage inventory

| Stage | Implemented | Executable (mock) | QC connected | Lineage verified | Status |
| --- | --- | --- | --- | --- | --- |
| 1 Character design options | Yes | Yes | Yes | Yes | **Verified** (unit + integration) |
| 2 Reference sheets (4 views) | Yes | Yes | Yes | Yes | **Verified** |
| 3 Expressions | Yes | Yes | Yes | Yes | **Verified** (TLL fixture + bible) |
| 4 Costumes | Yes | Yes | Yes | Partial | **Verified** (Meera gating integration) |
| 5 Props | Yes | Yes | Yes | Partial | **Verified** (blocked on costume gate) |
| 6 Locations | Yes | Yes | Yes | Partial | **Partially implemented** (depends `continuePastExpressions`) |
| 7 Scene keys | Yes | Yes | Yes | Partial | **Partially implemented** (same) |
| 8 Storyboard frames | Yes | Yes | Yes | Partial | **Partially implemented** (shot `needsImage` filter) |
| 9 Keyframes (first/middle/last) | Yes | Yes | Yes | Partial | **Partially implemented** |
| 10 FRAME_PATCH | Yes | Yes | Yes | Partial | **Implemented but unverified** (single path in `runKeyframeFrames`; no dedicated integration test) |
| 11 Handoff (Studio / files) | Yes | Yes | N/A | Yes | **Partial** — local `outputs/` only; **no Asset Manager** |
| G1 Look & Voice | Yes | Yes | Gate only | Yes | **Verified** — human; QC pass ≠ G1 |
| Element sources (Kling) | Yes | Read-only | Gate | Yes | **Verified** (`requestElementSources`) |
| Character revision | Yes | Yes | Yes | Yes | **Implemented** (`runCharacterRevision`) |
| Repair ladder | Yes | Yes | Yes | Yes | **Verified** (integration) |

## Stage notes

### Stage 1 — Character design

- **Orchestrator:** `runCharacterDesign` — `candidateCount` (default 3 heroes), `maxAttempts` repair per concept.
- **Inputs:** `projectFixtureSchema`, character card via `buildCharacterFacePrompt` / full body.
- **Registration:** `persistResponse` → `assets/{id}/image.png`, `metadata.json`, `qc.json`.
- **Selection:** `productionSelection` does **not** auto-approve; `selectedDesign` needs QC qualify + (`g1_only` or Studio approval).
- **Auto-advance:** None until design eligible + `advancePipeline`.

### Stage 2 — Reference views

- **Orchestrator:** `runReferenceSheet` — views `front`, `three_quarter`, `back`, `profile`.
- **Parent:** `parentAssetId` + `referenceAssetIds` → approved design.
- **Repair:** `generateReferenceViewWithRepair` + optional `authorizeRepair`.
- **Gate:** `sheetStartBlock` blocks stale / non-Studio-approved identity (policy-dependent).

### Stage 3 — Expressions

- **Orchestrator:** `runExpressions` — `requiredExpressions(project, character)` from world bible.
- **References:** Approved sheet views (4) when available.
- **TLL policy:** G1 + `autoStartExpressions` / stage actions; `g1_only` skips multi-char G1 file.

### Stages 4–10

- **Orchestrator:** `src/workflows/deliverables.ts` — chained from `advancePipeline` when `continuePastExpressions: true`.
- **Props:** `costumeReady` gate — costume QC + approval pattern.
- **Storyboard:** Only shots with `needsImage` in fixture.
- **Keyframes:** Requires QC-passed `storyboard_frame`; `frame_patch` uses `buildFramePatchPrompt` + `deliverableType: frame_patch`.

### Handoff

- **Working store:** `FileAssetStore` under `EROS_OUTPUT_ROOT` — **not** canonical Asset Manager.
- **Artifacts:** `manifest.json`, `gallery.html`, `g1.json`, `executions/*.json`, optional `provider_calls.json`.
- **Studio:** Review cards, QC display, human decisions — no GCS upload API in repo.