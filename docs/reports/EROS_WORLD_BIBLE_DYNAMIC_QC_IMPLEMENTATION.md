# World Bible–driven dynamic QC — implementation

**Date:** 2026-12-21

## What existed

- Static checklist builders parameterized by `ProjectFixture` (`buildImageChecklist`).  
- Thin `worldBibleFactsForAsset` (character card only).  
- MCP `get_qc_packet` without stage-specific requirement bundle.

## What changed (code)

| File | Change |
|------|--------|
| `apps/production/src/qc/world-bible-qc-context.ts` | **New** — `worldBibleQcContext()` per asset/stage |
| `apps/production/src/qc/get-qc-packet-for-asset.ts` | Exposes `worldBibleQc` on bundle |
| `apps/production/src/mcp/eros-qc-mcp.ts` | Payload field `world_bible_qc` |
| `apps/production/src/qc/record-independent-verdict.ts` | **Fix** — assess uses `qcApprovedReferences` (matches packet) |
| `plugin/eros/skills/qc-judgement/SKILL.md` | Instructs use of `world_bible_qc`; no irrelevant requirements |
| `packages/contracts/src/schemas.ts` | Expression id `fearful` added |
| `apps/production/src/look/world-bible.ts` | Canonical expression set includes `fearful` |

## Behaviour

1. Server builds checklist + technical measurements (unchanged IDs).  
2. Server adds **World Bible QC context** (character, expression, costume, prop, location, scene, shot, continuity, film style, evaluation dimensions).  
3. Claude answers **only checkable semantic items**; uses context to judge relevance.  
4. Generation prompt still excluded; `sawGenerationPrompt: false`.

## Tests

- `tests/unit/world-bible-qc-context.test.ts`  
- `tests/unit/record-independent-qc-references.test.ts`  
- `tests/integration/the-blue-hour-mocked-lookdev.test.ts` (mocked generation)

## Not done in this pass

- Replacing semantic item IDs with fully dynamic per-request rows (would be checklist definition change).  
- Paid end-to-end Opus on THE BLUE HOUR.