# EROS — First Two Stages QC Test Results

## Tests added / updated

| File | Purpose |
| --- | --- |
| `tests/unit/character-design-qc-v2-simple.test.ts` | New — 2-item design checklist, verdict, technical unreadable, workflow uncertainty |
| `tests/unit/reference-view-qc-v2-simple.test.ts` | New — 2-item reference checklist, view tweaks, leakage guards |
| `tests/unit/tll-gallery-verdict.test.ts` | New — fail reasons, technical vs semantic, border classes |
| `tests/unit/task-specific-qc.test.ts` | Updated — v2_simple design items + g1_only report fields |
| `tests/unit/the-last-letter-world-bible.test.ts` | Updated — design checklist expectations |
| `tests/unit/aarav-reference-view-resolution.test.ts` | Updated — v2_simple semantic set |
| `tests/integration/workflow-gates.test.ts` | Updated — mock semantic item id for design-fail mode |

## Execution (no paid Claude)

```bash
node --experimental-strip-types --test \
  tests/unit/character-design-qc-v2-simple.test.ts \
  tests/unit/reference-view-qc-v2-simple.test.ts \
  tests/unit/tll-gallery-verdict.test.ts \
  tests/unit/task-specific-qc.test.ts \
  tests/unit/the-last-letter-world-bible.test.ts \
  tests/unit/aarav-reference-view-resolution.test.ts
```

**Result:** 34 passed, 0 failed.

Expression baseline unchanged: `tests/unit/expression-qc-simple.test.ts` (not re-run in this batch; no edits to `expression-checklist.ts`).

## Historical integrity

- Batch `tll_full_2026-12-17T11-29-08-817Z_96f6fe7b`: no re-QC, no submission JSON edits, costs/tokens unchanged.
- Gallery export re-reads existing submissions only (`loadTllGalleryData`); adds technical rows and fail reasons for display.
- Ports 4173 / 4183 not modified. Cloudflare tunnel URL not changed (refresh static files under `dist/tll-qc-gallery` only).

## Remaining issues

- Deterministic `no_watermark` corner contrast can fail neutral plates while semantics pass; repair/regen is technical, not checklist loosening.
- Some historical submissions show `verdict: fail` with all recorded semantic passes and no technical fail in snapshot — investigate separately (recording merge), not altered here.