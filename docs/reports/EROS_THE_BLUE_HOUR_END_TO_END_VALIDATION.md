# THE BLUE HOUR — end-to-end validation

**Project:** `THE_BLUE_HOUR` (isolated from THE LAST LETTER)  
**Fixture:** `fixtures/THE_BLUE_HOUR/project.json`  
**Narrative doc:** `examples/world-bibles/the-blue-hour/world-bible.md`

## Fixture

- Generated via `scripts/fixtures/generate-the-blue-hour-fixture.ts`  
- Passes `assertWorldBibleValid`  
- `lookDevApprovalGate: g1_only`  
- 3 characters, 6 expressions each (incl. `fearful`), costumes, props, locations, scenes SC001–SC004, shots

## Execution status

| Stage | Status | Evidence |
|-------|--------|----------|
| A Character designs | **Mocked** — 3 options requested for Nila; completed | `tests/integration/the-blue-hour-mocked-lookdev.test.ts` |
| B Reference views | **Not run** (paid/mock batch) | — |
| C Expressions | **Not run** | — |
| D–G Costumes/props/locations/scene keys | **Not run** | — |
| Repair ladder | **Not run** on Blue Hour | — |
| Opus QC | **Not run** on Blue Hour | — |
| G1 package | **Not assembled** | — |

## Mocked test proof

- `runCharacterDesign` with mock provider → `completed`  
- QC packet includes `worldBibleQc` with Nila crescent mark  
- Checklist version `character_design_v2_simple`

## Next steps (paid)

1. Run look-dev coordinator with ledger caps on `THE_BLUE_HOUR` output root only.  
2. Semantic QC with `claude_code_opus` per stage after technical pass.  
3. `summarizeLookDevPackage` + human `recordLookDevG1IfReady` at G1.