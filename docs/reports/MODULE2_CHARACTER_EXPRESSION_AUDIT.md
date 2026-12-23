# Module 2 character and expression audit

Source: Harsha's Module 2 image-generation document, version 1.0, 10 December 2026. The playbook and image-generation plan were not used. No paid call was made for this correction. No GPU was used. Mira and Anaya records were not overwritten.

| Requirement | Current implementation | Correction | Verification |
| --- | --- | --- | --- |
| Hero design N=3, human selects | `requestDesignOptions` returns three options with `selected: false` | A person selects through `recordReviewDecision`. The comparison file can recommend one option and does not approve it | `tests/unit/lookdev-tools.test.ts`, Meera mock |
| Sheet from the selected design | `runReferenceSheet` | `request_sheet` refuses a design that is not approved | Same tool test |
| Element sources | `requestElementSources` | Records the approved design and four views. No costume. `g1Locked` stays false | Anaya and Meera tests |
| Expressions from the approved sheet | `runExpressions` | Default advance stops after expression checks. Costume starts only when `continuePastExpressions` is set | Pipeline, Anaya, and Meera tests |
| Independent QC | Packet, validator, stored report | New reports use reviewer `qc-reviewer` and verdict `pass`, `fix`, or `fail`. Legacy `image-qc-reviewer` reports still parse | `tests/unit/qc-contract.test.ts` |
| `needs_person` | Workflow field on the asset and report | It is not an overall QC verdict. A required `not_visible`, low-confidence required pass, or exhausted repair ladder sets this state and a `fail` verdict | QC contract and Meera repair test |
| Repair ladder, cap 4 | `controlledRepairStep` inside design and expression runs | Same request, then a revised prompt, then stop. Targeted edit is unavailable on the Nano Banana 3 adapter. An alternative model is unavailable. A lost response is not retried | `tests/unit/repair-reservation.test.ts`, Meera repair test |
| G1 | Separate from QC and from design selection | `recordReferenceLibrary` writes `g1.json` only when every approved sheet view has QC `pass`. The Meera mock did not write it | Meera test |
| Provider | Nano Banana 3 only | `gemini-nano-banana-3` is the selected project provider. Mock mode remains. No second generator and no model router | `docs/modules/image-generation.md` |
| Real output | Existing Mira images | Meera is a labelled mock. The ledger is still 11 of 11 succeeded calls | `docs/reports/MEERA_CHARACTER_WORKFLOW_DEMO.md` |

## QC schema

Before this correction, new reports were stored with reviewer `image-qc-reviewer`, and `needs_person` was used as an overall verdict. The independent validator expected reviewer `qc-reviewer`.

After this correction, a new report stores reviewer `qc-reviewer`, verdict `pass | fix | fail`, and optional `workflowState` `needs_person | clear`. The asset `qcStatus` field still accepts a historical `needs_person` so Mira's existing files load. Those files were not rewritten.

A missing required answer, a required `fail`, or a required `not_visible` cannot produce an overall `pass`. `not_visible` is not converted to `pass`.

## Repair limits

The Nano Banana client only posts a full-image interaction. It has no edit or mask call, so the targeted-edit step is recorded as unavailable and is not described as done. An alternative model is not configured, because Nano Banana 3 is the only selected provider. The expression runner performs at most four generation attempts, and only when `authorizeRepair` is set. The default path does not retry. When the next supported step does not exist, the latest asset stays QC `fail` and its workflow state becomes `needs_person`.

## Selection and G1

Claude's comparison can name a recommended design. That file does not select it. `recordReviewDecision` is the approval writer. A technical QA pass does not approve an image. An independent QC pass does not approve an image. A human approval does not change a QC `fail` into a `pass`. G1 is not marked complete by design selection, by QC, or by the Meera mock.

## Mira, unchanged

Neutral repair `ast_bcac6ea9-3e19-4057-9164-0a511894587a` remains a real image and a real QC `fail`. The original three expressions were not overwritten. The provider ledger is still 11 succeeded calls of `maxCalls` 11. Costume was not started for Mira.

## Meera

The first mock demonstration is recorded in `docs/reports/MEERA_CHARACTER_WORKFLOW_DEMO.md`. It is kept as a historical run. That run generated expressions after the sheet had failed QC. The correction is in `docs/reports/MEERA_WORKFLOW_GATING_CORRECTION.md`. A later mock run, `meera-gating-2026-12-15`, stops before selection. Neither run is a real Nano Banana generation.
