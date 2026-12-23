# EROS existing image re-QC — inventory

**Date:** 2026-12-17  
**Batch:** `reqc_2026-12-17T10-47-32-221Z_f43c3a6d`  
**Labels:** **SOURCE** (code/store) | **RUNTIME** (VM) | **DRY_RUN**

---

## Inclusion criteria

| Rule | Label |
|------|--------|
| Project has `outputs/<projectId>/` with `manifest.json` | **SOURCE** |
| Asset `lineage === "current"` | **SOURCE** |
| `mimeType` starts with `image/` | **SOURCE** |
| On-disk `image.png` or `image.jpg` exists and SHA-256 matches manifest | **DRY_RUN** |
| Image decodes (`probeStillImage.readable`) | **DRY_RUN** |

## Exclusion criteria

| Rule | Count this batch |
|------|------------------|
| No output directory (e.g. `ANAYA_DEMO`) | N/A (no assets) |
| Non-image deliverables / JSON-only paths | Excluded by type filter |
| Hash mismatch / missing file / corrupt decode | **0** excluded |

Assets **without** prior QC or Opus submissions are **included**.

---

## Totals

| Metric | Value |
|--------|------:|
| **Eligible images** | **74** |
| **Excluded** | **0** |
| **Projects with assets** | **5** |

### By project and deliverable type

| Project | character_design | character_reference_sheet | expression_set | **Total** |
|---------|-----------------:|--------------------------:|---------------:|----------:|
| `THE_LAST_LETTER` | 6 | 9 | 10 | **25** |
| `FIRST_LIGHT_DEMO` | 3 | 4 | 4 | **11** |
| `AARAV_DEMO` | 3 | 4 | 5 | **12** |
| `MEERA_DEMO` | 3 | 4 | 7 | **14** |
| `MEERA_GATING` | 3 | 4 | 5 | **12** |

---

## Per-asset fields captured in batch manifest

`outputs/claude-opus-reqc/reqc_2026-12-17T10-47-32-221Z_f43c3a6d/batch-manifest.json` (**DRY_RUN**):

- `evaluationId`, `projectId`, `assetId`, `assetType`, `stage`
- `targetSha256`, `referenceAssetIds`, `referenceSha256`
- `checklistId` / `checklistVersion` (task-specific)
- `packetId` (hash-bound)
- `pictureDelivery` (per-index JPEG sizes)
- `priorQcVerdict`, `priorSubmissionIds`
- `filePath`, dimensions, `byteLength`, `modelId`

---

## Historical QC (append-only; not modified)

| Project | `qc.json` files (hash snapshotted) | `qc-verdict-submissions` |
|---------|-----------------------------------|---------------------------|
| THE_LAST_LETTER | 25 | 5 (**SOURCE**) |
| FIRST_LIGHT_DEMO | 11 | 0 |
| AARAV_DEMO | 12 | 0 |
| MEERA_DEMO / MEERA_GATING | 12 / 12 | 0 |

Pre-batch SHA-256 inventories:  
`outputs/claude-opus-reqc/reqc_2026-12-17T10-47-32-221Z_f43c3a6d/integrity-snapshot-before.json` (**DRY_RUN**).

---

## G1 status (read-only)

| Project | `g1.json` |
|---------|-----------|
| THE_LAST_LETTER | present |
| AARAV_DEMO | present |
| MEERA_GATING | present |
| FIRST_LIGHT_DEMO, MEERA_DEMO | none |

---

## Expression checklist (`v2_simple`)

Unchanged semantic items (**SOURCE** `expression-checklist.ts`):

1. `character_identity`
2. `requested_expression_present`

Reference views use `reference_view_v1` including `requested_view_match` (**SOURCE**).