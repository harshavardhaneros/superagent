# Agent design

The coordinator (`plugin/eros/agents/image-production-coordinator.md`) reads a deliverable type and calls one workflow. Agents exchange asset ids and JSON records, not chat transcripts.

| Agent | Trigger | Implemented runner | Required input | Tools | Output |
| --- | --- | --- | --- | --- | --- |
| Image production coordinator | A deliverable name | `routeDeliverable` | deliverable type | workflow table | agent name, milestone, implemented flag |
| Character designer | New character with no approved face | `runCharacterDesign` | project fixture, character code, framing | prompt recipe, provider, store, QC | candidate assets, QC, pending selection |
| Reference sheet maker | Approved identity asset | `runReferenceSheet` | identity asset id, view list | same, plus the identity bytes | sheet asset that lists the identity reference |
| Expression maker | Approved face, expression list | not wired | face asset id | recipe `expression_set` | expression sheet |
| Costume designer | Approved face plus costume record | not wired | face asset id, costume code | recipe `costume_design` or `costume_edit` | costume asset |
| Prop designer | Prop record | not wired | prop code | recipe `prop_design` | prop asset |
| Location and scene designer | Location or scene code | not wired | location, and for a scene key the location asset | two recipes, never mixed | location design or scene key |
| Storyboard maker | Shot with `needsImage` | not wired | shot plus approved references | recipe `storyboard_frame` | one frame |
| Keyframe maker | Charith keyframe request | not wired | position and references | keyframe or frame-patch recipe | one still |
| Image QC reviewer | After every generation | `reviewImage` | checklist, pixels, reference pixels | measurement, visual inspector | `pass`, `fix`, `fail`, or `needs_person` |

## Shared rules

- QC input has no generation prompt. `sawGenerationPrompt` is fixed to `false`.
- A workflow cannot mark its own image approved. Approval is `pending` until `approve`.
- Reference sheets refuse an unapproved identity.
- Attempt caps are enforced in the runner.
- Missing later workflows return `implemented: false` rather than a fake image.

## Failure handling

Provider errors propagate with a stable code (`safety_refusal`, `rate_limit`, `timeout`, `no_image`, `reference_limit`, `paid_call_blocked`). A QC `fail` or `fix` on character design may run one targeted revision, then stop. `needs_person` stops the loop and waits for a reviewer.

## Tests

`tests/unit` covers schemas, prompt wording, provider parsing, reference limits, and the paid-call lock. `tests/integration/character-workflow.test.ts` covers design, approval gating, reference-sheet bytes, the repair cap, and coordinator routing.
