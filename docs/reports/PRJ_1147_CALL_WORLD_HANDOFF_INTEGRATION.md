# PRJ_1147_CALL — World hand-off integration

**Date:** 2026-12-21  
**Authoritative JSON:** `PRJ_1147_CALL-world-handoff-rev57.json` (unchanged)  
**Human brief:** `PRJ_1147_CALL-world-brief-rev57.html` / `.md`

## Contract validation

| Check | Result |
| --- | --- |
| `WorldHandoff` / `world-handoff-v1` Zod schema (`packages/contracts/src/world-handoff.ts`) | **PASS** |
| Identity: handoff_id `928b7763-ce89-4104-8ec5-cc555f73b2a0` | **PASS** |
| Project `PRJ_1147_CALL`, bible_rev **57** | **PASS** |
| Package sha256 `d5f5cb7b…fd674d` | **PASS** (matches JSON) |
| Counts: 8 / 8 / 19 / 12 scenes / 27 continuity / 161 G1 items | **PASS** |
| HTML cross-check (project, rev 57, Characters (8), Scene keys (12), G1 (161)) | **PASS** |

**Note:** Local `JSON.stringify(world)` digest does not reproduce the world-stage sha256; the package checksum is trusted as recorded at hand-off.

## Integration path (single schema)

1. **`worldHandoffSchema`** — validates frozen package (no second bible schema).
2. **`world-handoff-io.ts`** — load, identity assert, HTML cross-check, `readSourced()` provenance helper.
3. **`handoff-to-fixture.ts`** — maps hand-off → existing `ProjectFixture` (+ `worldHandoffBinding` metadata).
4. **`handoff-manifest.ts`** — deliverable rows for image stages A–F.
5. **Fixture:** `fixtures/PRJ_1147_CALL/project.json` (generated via `--write-fixture`; Rishi files untouched).
6. **QC:** `worldBibleQcContext()` reads `worldHandoffBinding` and reminds reviewers that **161 inferred choices are not approved facts**.

## Provenance handling

- Script / writer / inferred sources remain on the hand-off JSON; the adapter copies **values** into fixture fields for generation/QC text.
- Inferred fields are generation **working targets**; G1 confirmation list is preserved on the binding (`toConfirmAtG1Count: 161`).
- Era separation: costumes keyed with `FLASHBACK_1` vs `PRESENT` in `storyDay` strings; scene keys carry `era` on manifest rows.

## Commands

```bash
npx tsx scripts/production/prj-1147-validate-handoff-and-manifest.ts --write-fixture
npx tsx --test tests/unit/world-handoff-prj-1147.test.ts
```