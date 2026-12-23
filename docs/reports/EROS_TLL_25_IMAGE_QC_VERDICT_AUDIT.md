# TLL 25-image QC verdict audit

**Latest Opus batch:** `tll_full_25_opus_reqc_v2_2026-12-18_live`  
**Dry manifest:** `tll_full_25_opus_reqc_v2_2026-12-18`  
**Campaign:** `tll_repair_campaign_2026-12-18_audit`  
**Machine-readable:** `outputs/THE_LAST_LETTER/repair-campaigns/tll_repair_campaign_2026-12-18_audit/qc-verdict-audit.json`

## Watermark (three former v1 exclusions)

| Asset | v1 (corner) | v2 detector | All technical | Opus in full-25 |
|---|---|---|---|---|
| `ast_1fec3a06…` | fail (historical prep) | pass | pass | yes — pass |
| `ast_071b82de…` | fail (historical prep) | pass | pass | yes — pass |
| `ast_251a555c…` | fail (historical prep) | pass | pass | yes — fail view only |

v2 version: `WATERMARK_DETECTOR_VERSION=v2`. Historical v1 failures remain on prep batch records; v2 results are append-only in dry `technical-v2-preread.json`.

Limited detector eval (one synthetic positive) — do not treat as production prevalence proof.

## Checklist version investigation

**Root cause:** Full-25 execute used `EROS_QC_CHECKLIST_PROFILE=full_25_opus_reqc`, which registered a separate version id `character_design_opus_reqc_v1` while emitting the **intended** semantic item ids.

| Stage | Expected version | Persisted (6 designs) | Runtime today | Semantic items delivered |
|---|---|---|---|---|
| Design | `character_design_v2_simple` | `character_design_opus_reqc_v1` | `character_design_v2_simple` | `character_traits_and_marks`, `character_design_consistency` ✓ |
| Reference | `reference_view_v2_simple` | match | match | `character_identity`, `requested_view_match` ✓ |
| Expression | `v2_simple` | match | match | `character_identity`, `requested_expression_present` ✓ |

**Conclusion:** Version **label** mismatch on 6 design assets only. **Semantic checklist delivered to Opus matched spec** (verified on submissions). **Re-evaluation for label only:** not required. **Code fix:** design checklist consolidated under `character_design_v2_simple` with new item ids (Dec 2026).

Runtime path: `resolveTaskQcMetadata` → `buildImageChecklist` → `getQcPacketForAsset` → staged `qc-reviewer` + `qc-judgement` → MCP → `recordIndependentVerdict` → dashboard.

## Independent validation (25 assets)

| Classification | Count |
|---|---:|
| `qc_valid_pass` | 19 |
| `confirmed_repairable_failure` | 4 |
| `qc_verdict_uncertain` | 2 |
| `technical_blocked` | 0 |

**Uncertain (human review, not auto-repair):** `ast_829d4081…` (Arjun 3q, fail confidence 0.72), `ast_c56c142d…` (Kavya 3q, fail confidence 0.72).

### Reference views (9) — audit notes

| Asset | Requested | Opus | Independent read |
|---|---|---|---|
| `ast_1f319809…` profile | fail | **Confirmed** — three-quarter yaw, far eye visible |
| `ast_829d4081…` 3q | fail | **Confirmed** — near-frontal yaw |
| `ast_a1a06b05…` profile | fail | **Confirmed** — not perpendicular profile |
| `ast_251a555c…` 3q | fail | **Likely confirmed** — material view mismatch |
| `ast_c56c142d…` 3q | fail | **Borderline** — moderate yaw; prior investigation flagged possible `needs_person`; Opus fail at 0.8 confidence |
| Passing refs (4) | pass | No evidence reviewed here contradicts pass |

### Kavya scar design (`ast_0c19519e…`)

- Brief: `MARK_KAVYA_CHEEK_SCAR`, own **left** cheek.
- Frontal plate; own-left = **screen-right** — framing allows inspection.
- Opus + audit: **distinct scar absent** (freckle texture only) → **confirmed_repairable_failure**.

## Historical integrity

Prep batch `tll_v2_simple_reqc_live_2026-12-18_prep`, submissions, costs, G1 unchanged.