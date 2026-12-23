# EROS task-specific checklist fix

**Date:** 2026-12-17

## Expression checklist

**Module:** `src/qc/expression-checklist.ts` (version `v2_simple`)

Changes:

- `buildExpressionImageChecklist` now takes `references: ApprovedReference[]` instead of sliced `identityItems` from `approved(references, "character_identity")`.
- `character_identity` uses `expressionIdentityReferenceIds(references)` — approved current `character_design` or `character_reference_sheet` assets.
- `requested_expression_present` uses `expressionPrimaryReferenceId(references)` (front sheet, else first sheet) only as optional context in `referenceAssetIds`; judgment remains on the target image.

## Identity assessment

- Expression tasks compare **observable** face/hair/structure to approved sheets; they do not require pose, lighting, or expression to match a reference still.
- When no approved identity-bearing ref is attached, `character_identity` stays `checkable: false` with explicit `unavailableReason` (unchanged policy).
- `not_visible` remains the answer for genuinely unobservable identity detail; transport/delivery outages are rejected by `validateSemanticEvidenceItem` (`src/qc/verdict-evidence.ts`).

## Reference-role mapping

**New:** `src/qc/reference-roles.ts`

| Ref deliverable | Target deliverable | QC role |
| --- | --- | --- |
| `character_design` | any | `character_identity` |
| `character_reference_sheet` | `expression_set` | `character_reference_view` |
| `character_reference_sheet` | other | `character_identity` |

**Updated:** `approvedReferences()` in `src/qc/get-qc-packet-for-asset.ts` assigns these roles when building checklist inputs.

Packet image labels remain `reference:<view>:<assetId>` / `target:...` in `collectQcPacketImages` (transport labels).

## Verdict evidence

Extended delivery-failure detection:

- Base64-only / not viewable wording
- “persisted to a file” / cannot inspect image

Regression: `tests/unit/verdict-evidence.test.ts`

## Simulated TLL-style regression

`tests/unit/expression-reference-roles.test.ts` — four approved sheets with `character_reference_view` roles → `character_identity.checkable === true` and four identity ref ids (does **not** assert pass on real Arjun/Kavya pixels).

Other task types (costume, prop, location, reference view, etc.) unchanged; still routed via `checklist-v2.ts` / `task-qc-registry.ts`.