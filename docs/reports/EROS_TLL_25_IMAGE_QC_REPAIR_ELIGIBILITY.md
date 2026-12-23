# TLL 25-image repair eligibility

**Post-audit classification** — Opus `fail` alone does not authorize repair.

| Group | Count | Action |
|---|---:|---|
| **A** Valid pass | 21 | No repair |
| **B** Confirmed repairable | 2 | Repair ladder after explicit generation auth |
| **C** Uncertain | 2 | Human review — no auto-regen |
| **D** Technical block | 0 | N/A (all v2 technical pass) |

## Group B — confirmed repair candidates

### 1. `ast_0c19519e-2b15-4ce3-856c-702e3e5f3847` (Kavya design)

- **Failed item:** `character_traits_and_marks`
- **Defect:** Required own-left cheek scar absent where visible.
- **Feedback:** Add explicitly required small scar on Kavya's own-left cheek (screen-right when facing camera), matching approved design reference. Preserve face structure, hair, skin tone, eyes, clothing, grey plate. Do not use freckles/pores as substitute.
- **Smoke-test preferred:** Yes (after `NANO_BANANA_ALLOW_PAID=true`).

### 2. `ast_a1a06b05-368c-438f-908b-bff47b473f31` (Kavya profile)

- **Failed item:** `requested_view_match`
- **Defect:** Head yaw is three-quarter; both eyes visible — not profile slot.
- **Feedback:** Rotate head to true side profile per project reference: one eye visible, clear nose/lip/chin silhouette, far eye occluded. Preserve identity, hair, skin, brows, clothing.

## Group C — human review (do not auto-repair)

- `ast_251a555c-db75-4bf3-92ce-c37c45712663` — Kavya three-quarter, near-frontal yaw.
- `ast_c56c142d-0b6a-44b0-aac9-8a49b9995439` — Kavya three-quarter, borderline yaw.

## Opus fails overturned to pass (Group A)

- `ast_1f319809-…` — Arjun profile (incorrect Opus view read).
- `ast_829d4081-…` — Arjun three-quarter (over-strict yaw estimate).

## Artifacts

- `repair-candidates.json` — **2** Group B prompts (`scripts/repair/tll-repair-smoke-prep.ts`)
- `dashboard-audit-overlay.json` — per-card audit fields for dashboard