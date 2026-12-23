# TLL full 25-image Opus re-QC — integrity

## Preserved (unchanged)

- **Historical live batch:** `tll_v2_simple_reqc_live_2026-12-18_prep` (17 pass / 5 fail / 3 excluded, USD 2.766387)
- Prior `qc-verdict-submissions` for that `batchId`
- Per-asset `qc.json` hashes from prep (`integrityBefore` in dry manifest)
- G1 snapshot hash in dry manifest `integrityBefore`
- Original PNG assets and hashes
- Investigation artifacts under `outputs/.../investigations/`
- Dashboards on **4173** and **4183** (not modified)
- Cloudflare tunnel URL `<tunnel-url>` (tunnel not reconfigured)

## New artifacts only

- Dry: `outputs/THE_LAST_LETTER/claude-opus-reqc/tll_full_25_opus_reqc_v2_2026-12-18/`
- Live: `outputs/THE_LAST_LETTER/claude-opus-reqc/tll_full_25_opus_reqc_v2_2026-12-18_live/`
- Append-only submissions tagged `batchId: tll_full_25_opus_reqc_v2_2026-12-18_live`

## Canonical approved designs (identity reference)

| Character | Asset | Approval |
| --- | --- | --- |
| Arjun | `ast_7fc24432-6ce5-405a-bea2-bdc8b6b98709` | approved |
| Kavya | `ast_0c19519e-2b15-4ce3-856c-702e3e5f3847` | approved |

Recorded in dry manifest `canonicalApprovedDesign`. Expression and reference packets use this design when `EROS_QC_CANONICAL_DESIGN_IDENTITY=1`.