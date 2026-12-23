# EROS QC reviewer skill corrections (post-investigation)

## Files changed (production reviewer — single path)

| File | Change |
| --- | --- |
| `plugin/eros/agents/qc-reviewer.md` | Require `Skill(eros:qc-judgement)`; verify picture labels; view evidence policy; ambiguity → `not_visible`; step numbering fixed |
| `plugin/eros/skills/qc-judgement/SKILL.md` | Full **reference view** definitions; head vs gaze; screen vs own-left; structured evidence; pass/fail/not_visible policy |
| `plugin/eros/skills/reference-sheets/SKILL.md` | Point to `reference_view_v2_simple` + `qc-judgement` |
| `apps/production/src/qc/claude-code/session-profile.ts` | **Stage `skills/qc-judgement` and `skills/reference-sheets`** into scratch plugin (runtime parity with repo) |
| `apps/production/src/qc/pixels.ts` | Watermark **v2** detector + `analyzeCornerWatermark` (technical path; not Opus skill) |
| `apps/production/src/qc/review.ts` | `watermarkDetectorVersion` on new `measureImage` results |

No second competing reviewer agent was introduced.

## Required reviewer behaviour (now documented)

1. Read requested view from packet / task metadata.
2. Inspect target, then matching reference(s), then crops — confirm labels.
3. Separate head yaw, gaze, body orientation.
4. Apply operational view table (no invented degrees).
5. Multi-cue evidence for `requested_view_match` on fail; concise on pass.
6. Ambiguous orientation → **`not_visible`** (→ **`needs_person`**), not confident fail.
7. Never pass/fail on filename or generation prompt (still excluded from packet).

## Staging fix (critical)

Before:

```33:58:apps/production/src/qc/claude-code/session-profile.ts
// Only qc-reviewer.md + plugin.json copied to scratch
```

After: recursive copy of `skills/qc-judgement` and `skills/reference-sheets` under staged `plugin/skills/`.

`claudeQcArgs` already allows `Skill(eros:qc-judgement)`; staging now makes the skill resolvable.

## Tests

- `npm test` — **360/360 pass**, including `tests/unit/watermark-detector.test.ts`.
- `node --experimental-strip-types scripts/qc/watermark-detector-eval.ts` — writes investigation eval matrix.

## Downstream effects

- **Historical** Opus submissions, costs, and dashboard **unchanged**.
- **New** Opus sessions should load updated agent + skills from staged copies.
- **New** technical measurements report `watermarkDetectorVersion: "v2"`; historical `qc.json` hashes unchanged until assets are re-measured in a new evaluation.

## Optional follow-up (not executed)

- Live Opus re-QC on eight assets (5 fails + 3 exclusions after v2 technical pass): estimate ~8 × ~$0.11 ≈ **$0.90+** (cache-dependent); requires explicit approval.