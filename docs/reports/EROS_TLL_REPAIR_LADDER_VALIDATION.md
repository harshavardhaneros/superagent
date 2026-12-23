# Repair ladder validation (Kavya scar smoke)

| Step | Result |
|---|---|
| 1. Consumed QC failure (`character_traits_and_marks`) | Yes (audit + smoke prep) |
| 2. Correct parent asset / hash | Verified before call |
| 3. Character brief / scar requirement | In repair prompt |
| 4. Approved reference | Parent image bytes attached to Nano Banana call |
| 5. Actionable feedback | User-specified localized scar instruction |
| 6. Nano Banana workflow | `image_repair` step via `runCharacterRevision` |
| 7. Child asset + lineage | `ast_f4a114d0…` · `parentAssetId` set |
| 8. Original preserved | Parent hash unchanged |
| 9. Technical QC | Automated v2 suite — pass |
| 10. Independent Opus QC | `runOpusImageQc` — pass (`character_design_v2_simple`) |
| 11. Costs | Ledger + Opus usage recorded |
| 12. Final status | `repair_qc_passed` |

## Limitations (documented, not bugs)

- **No masked region edit** — policy blocks `targeted_edit`; revision uses full-frame generation with parent reference (composition preserved in practice on this run).
- **Script gap fixed:** smoke orchestrator now requires `catalog` + `ledger` on `WorkflowDeps`; cost read via `ledger.get(providerCallId)`.

## Regression

- `tests/unit/design-checklist-version-metadata.test.ts` — persisted design checklist label matches runtime.