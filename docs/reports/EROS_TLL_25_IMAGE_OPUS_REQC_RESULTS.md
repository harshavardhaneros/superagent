# TLL full 25-image Opus re-QC — results

**Live batch:** `tll_full_25_opus_reqc_v2_2026-12-18_live`  
**Completed:** 2026-12-18

## Totals

| Metric | Count |
| --- | ---: |
| Assets inventoried | 25 |
| Opus reviewed | 25 |
| Technical exclusions | 0 |
| **pass** | **19** |
| **fail** | **6** |
| **needs_person** | **0** |
| Pending | 0 |

## Technical v2 re-gate (formerly watermark-excluded)

| Asset | v2 `no_watermark` | Opus verdict |
| --- | --- | --- |
| `ast_1fec3a06…` Kavya design | pass | pass |
| `ast_071b82de…` Kavya design | pass | pass |
| `ast_251a555c…` Kavya three_quarter | pass | fail (`requested_view_match`) |

Evidence: `outputs/THE_LAST_LETTER/claude-opus-reqc/tll_full_25_opus_reqc_v2_2026-12-18/technical-v2-preread.json`

## Failures (semantic)

| Asset | Stage | Failed item(s) |
| --- | --- | --- |
| `ast_0c19519e…` | Kavya design | `character_traits_and_marks` (distinct own-left scar) |
| `ast_1f319809…` | Arjun profile | `requested_view_match` |
| `ast_829d4081…` | Arjun three_quarter | `requested_view_match` |
| `ast_a1a06b05…` | Kavya profile | `requested_view_match` |
| `ast_251a555c…` | Kavya three_quarter | `requested_view_match` |
| `ast_c56c142d…` | Kavya three_quarter | `requested_view_match` |

Per-asset JSON: `outputs/THE_LAST_LETTER/claude-opus-reqc/tll_full_25_opus_reqc_v2_2026-12-18_live/live/`