# TLL repair ladder smoke test

**Status:** Audit complete; **paid generation not executed** (repair deferred per audit-first policy).

| Step | Status |
|---|---|
| Independent audit | Done |
| Group B inventory (2 assets) | Done |
| Prompt for `ast_0c19519e-…` scar | `repair-smoke-prep.json` |
| `runCharacterRevision` / ladder execution | **Not run** |
| Post-repair technical + Opus QC | N/A |
| Child asset lineage | N/A |

**When authorized:**

```bash
NANO_BANANA_ALLOW_PAID=true npx tsx scripts/repair/tll-repair-smoke-execute.ts --live --confirm-paid
```

Then Opus QC child with `character_design_v2_simple` semantics. Max **2** attempts per asset without explicit user extension.

**Result:** No before/after comparison yet — see `EROS_TLL_REPAIR_LADDER_RESULTS.md` for prior empty run record.