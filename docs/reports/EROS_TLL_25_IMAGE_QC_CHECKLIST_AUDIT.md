# TLL 25-image production QC checklist audit

**Batch:** `tll_full_25_opus_reqc_v2_2026-12-18_live`  
**Machine-readable:** `outputs/THE_LAST_LETTER/repair-campaigns/tll_repair_campaign_2026-12-18_audit/image-by-image-qc-audit.json` → `productionChecklistAudit`

## Runtime path (verified)

`resolveTaskQcMetadata` → `buildImageChecklist` (+ `adjustReferenceViewChecks` for reference views) → `getQcPacketForAsset` → staged **`qc-reviewer`** / **`qc-judgement`** (`plugin/eros/skills/qc-judgement/SKILL.md`) → MCP (`get_qc_packet`, `get_qc_picture`, `record_qc_verdict`) → `recordIndependentVerdict` → persistence + dashboard.

Technical checks are built in `checklist-v2.ts` (`TECHNICAL` array) and evaluated in `technical-v2.ts` **before** semantic Opus review.

## Stages in this batch (25 images)

| Stage | Checklist version (runtime) | Semantic item IDs | Delivered to Opus? |
|---|---|---|---|
| Character design (6) | `character_design_v2_simple` | `character_traits_and_marks`, `character_design_consistency` | Yes — **persisted label** on batch: `character_design_opus_reqc_v1` (semantic equivalent) |
| Reference view (9) | `reference_view_v2_simple` | `requested_view_match`, `character_identity` | Yes — labels match |
| Expression (10) | `v2_simple` | `character_identity`, `requested_expression_present` | Yes |

No runtime fallback to legacy `v1_detailed` expression rows or old design micro-items for this batch.

### Character design — instructions

- **`character_traits_and_marks`:** Brief traits + `MARK_*` only where framing allows; no invented requirements (`character-design-checklist.ts`).
- **`character_design_consistency`:** Same character; major defects only — not lighting/background/attractiveness.

### Reference view — instructions

- **`requested_view_match`:** Head orientation vs slot (`front` / `profile` / `three_quarter` / `back`); gaze and shoulders noted separately; profile adjusted via `adjustReferenceViewChecks` to “perpendicular” wording.
- **`character_identity`:** Same person as parent design where visible; hidden-by-angle features not required.

### Expression — instructions

- **`character_identity`:** Same person; harmless expression/lighting variation OK.
- **`requested_expression_present`:** Overall emotion read — not micro brow/mouth/tear rules.

## Other production stages (not in this batch)

| Stage | Version | Module | In task registry |
|---|---|---|---|
| Costume | `costume_v1` | `costume-checklist.ts` | Yes |
| Prop | `prop_v1` | `prop-checklist.ts` | Yes |
| Location | `location_v1` | `location-checklist.ts` | Yes |
| Scene key | `scene_key_v1` | `scene-key-checklist.ts` | Yes |
| Storyboard frames | — | Generic stills items in `checklist-v2` default branch | No dedicated `deliverableType` |
| Keyframes | — | Keyframe cards inform expression fallback only | No dedicated QC task |
| Frame patches | — | **Not implemented** | — |

## Verdict / uncertainty

- Per-item: `pass` / `fail` / `not_visible` / `needs_person` (`qc-judgement` skill).
- Low confidence on required items → `needs_person`, not silent pass.
- Repair eligibility is **not** automatic on Opus `fail`; audited separately in this campaign.

## Watermark (v2)

Detector `WATERMARK_DETECTOR_VERSION=v2` in `pixels.ts`. All 25 images: technical `no_watermark` pass. Three former prep exclusions (`ast_1fec…`, `ast_071b…`, `ast_251a…`) pass v2; historical v1 fails remain on prep batch only (append-only).