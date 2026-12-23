# The Last Letter — World Bible fixture

Canonical project contract: `project.json` validated as `ProjectFixture` (`src/schemas.ts`).

- **Project ID:** `THE_LAST_LETTER` (filesystem slug; maps to user brief `the_last_letter`)
- **Outputs:** `outputs/THE_LAST_LETTER/` (generated assets, ledger, QC)

## How the Bible feeds generation

1. **Character design** — `character_face` recipe reads `characters[]`, marks (`ownSide`, stable `id`), and `filmStyle`. Plain studio portrait; story costume is not drawn on the design portrait checklist (`story_day_look` is `checkable: false`).
2. **Reference sheet** — After Studio selection of one design, four views are generated with the approved design as Image 1. Checklist uses view-specific rules (`reference-view-checklist.ts`).
3. **Expressions** — Five definitions per character in `expressions[]`; `requiredExpressions()` supplies QC expectations. **Blocked until G1** (four reference views + Studio approvals).
4. **Costumes / props / locations / scenes** — `costumes[]`, `props[]`, `locations[]`, `scenes[]`, `shots[]`, `keyframes[]` drive deliverable recipes and `buildImageChecklist()` per asset type.

## Validate (no provider calls)

```bash
npm run eros -- validate-bible --fixture fixtures/the-last-letter/project.json
```

## Design phase (paid Nano Banana 3 + Gemini 3.1 Pro QC when authorized)

```bash
export EROS_DEVELOPMENT_MODE=true
export NANO_BANANA_ALLOW_PAID=true

npm run eros -- character --fixture fixtures/the-last-letter/project.json \
  --character CHAR_KAVYA --candidates 3 --live --confirm-paid --ledger-project THE_LAST_LETTER

npm run eros -- character --fixture fixtures/the-last-letter/project.json \
  --character CHAR_ARJUN --candidates 3 --live --confirm-paid --ledger-project THE_LAST_LETTER
```

`--confirm-paid` authorizes both image generation and workflow vision QC. The ledger for `THE_LAST_LETTER` uses elevated caps when `EROS_DEVELOPMENT_MODE=true` (`EROS_DEV_MAX_CALLS`, `EROS_DEV_BUDGET_USD`).

## Studio

```bash
npm run eros -- review --fixture fixtures/the-last-letter/project.json --port 4174 --live --confirm-paid --ledger-project THE_LAST_LETTER
```

Open `/the-last-letter` on the review server. Human design selection is required before reference views; expressions do not auto-start.