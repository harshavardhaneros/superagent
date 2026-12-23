# EROS QC reference-view verdict investigation (TLL v2_simple re-QC)

**Batch (immutable):** `tll_v2_simple_reqc_live_2026-12-18_prep`  
**Calibration:** `outputs/THE_LAST_LETTER/claude-opus-reqc/investigations/reference-view-calibration-2026-12-18.json`

## Summary

Four Opus failures were exclusively on `requested_view_match` (`reference_view_v2_simple`). **Packet delivery and labels were correct** (design reference at picture 0, target at 1, screen face crops at 2–3). The dominant issue is **reviewer reasoning**: treating **visible far eye** and **pseudo-degree estimates** as decisive, with **thin written view definitions** in the staged plugin (skills were not copied to Opus scratch until this fix).

Independent visual review of the four targets:

| Asset | Requested | Independent head read | Opus fail | Assessment |
| --- | --- | --- | --- | --- |
| `ast_1f319809…` Arjun | profile | three_quarter (~45–60°) | yes | **Original fail justified** |
| `ast_a1a06b05…` Kavya | profile | three_quarter | yes | **Original fail justified** |
| `ast_829d4081…` Arjun | three_quarter | near_front (~15–20°) | yes | **Original fail justified** |
| `ast_c56c142d…` Kavya | three_quarter | borderline three_quarter (~30–45°) | yes | **Disagreement / uncertain** — revised skill would favor `not_visible` or human review over confident fail |

Fifth fail (`ast_0c19519e…` design scar) is **out of scope** for view orientation; see re-evaluation report.

## Runtime path (reference view QC)

1. **Task metadata** — asset `deliverableType` + `stage` (e.g. `profile`, `three_quarter`) on stored asset; dry manifest `stage` field.
2. **`resolveTaskQcMetadata`** — `apps/production/src/qc/task-qc-registry.ts`
3. **`buildImageChecklist`** — `apps/production/src/qc/checklist-v2.ts` + `buildReferenceViewSemanticItems` in `reference-view-semantic.ts`
4. **`adjustReferenceViewChecks`** — `reference-view-checklist.ts`
5. **`getQcPacketForAsset`** — `get-qc-packet-for-asset.ts` → independent packet builder
6. **MCP** — `apps/production/src/mcp/eros-qc-mcp.ts` (`get_qc_packet`, `get_qc_picture` JPEG delivery)
7. **Opus session** — `run-opus-image-qc.ts` → `prepareQcSessionDir` + `claudeQcArgs` → agent `eros:qc-reviewer`
8. **Instructions** — `plugin/eros/agents/qc-reviewer.md` + **`Skill(eros:qc-judgement)`** (now staged)
9. **Verdict** — `record-independent-verdict.ts` → schema validation → persistence / dashboard (4210 reads live prep outputs; unchanged)

## What Opus actually received (example: Arjun profile fail)

From dry manifest `pictureDelivery` for `ast_1f319809…`:

- 0: `reference:character_design:ast_7fc24432…`
- 1: `target:character_reference_sheet:ast_1f319809…`
- 2: `crop:screen-left-face`
- 3: `crop:screen-right-face`

Opus evidence correctly compared target vs design and cited **pic 3** (screen-right crop) but concluded with **“60–70°, not 90°”** — aligns with **over-weighting far-eye visibility** and **numeric angle claims**.

## Operational view definitions (adopted in skill)

See `plugin/eros/skills/qc-judgement/SKILL.md`:

- **front** — face toward camera; both eyes generally visible.
- **profile** — ~perpendicular; one eye normally visible; far eye hidden; not a broad three-quarter plane.
- **three_quarter** — between front and profile; both eyes may show; front and side planes visible.
- **back** — back of head; face not visible unless task allows.

**Head yaw ≠ gaze ≠ shoulders.** Screen-left/right vs character own-left/right documented. Crops are **screen** sides of the **target**, not synonyms for “profile direction.”

## Root cause

| Factor | Finding |
| --- | --- |
| Wrong reference paired | **Not observed** — design parent reference correct |
| Missing images | **Not observed** — 4× `get_qc_picture` in live JSON |
| Staged plugin missing skills | **Confirmed** — `prepareQcSessionDir` copied only agent markdown; **`qc-judgement` often unavailable at runtime** despite `allowedTools` |
| Reviewer policy | **Insufficient** — no ambiguity → `not_visible`; single-cue fails; invented degrees |

## Schema / uncertainty

`v2_simple` already maps required `not_visible` → workflow **`needs_person`** (`qc-reviewer.md` step 9). No schema extension required; instruction change only.

## Regression / calibration

- Calibration JSON (independent labels): investigations folder (above).
- Unit tests: existing `reference-view` / contract tests unchanged; watermark tests added separately.
- **No paid Opus re-run** in this investigation.