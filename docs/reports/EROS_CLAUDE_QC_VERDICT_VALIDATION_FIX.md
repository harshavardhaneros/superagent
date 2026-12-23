# Claude QC verdict validation fix

**Date:** 2026-12-17

---

## Pilot failure (reference sheet / delivery)

**LIVE** batch `cop_2026-12-17T09-55-30-836Z`: asset `ast_1f319809…` — multiple `record_qc_verdict` **refused** after 128 px thumbs; reviewer cited “did not render” / tiny copies.

**SOURCE** submission `qcsub_1797501369510_ast_0c19.json`: `not_visible` answers with delivery-outage wording (96×128 px review copy).

v2multi pilot (**SOURCE** `qcsub_1797490924987_ast_1f31.json`) showed valid `requested_view_match` **pass** when orientation evidence was explicit — different packet revision (pre–face-crop delivery).

---

## Root causes

1. **Image delivery** — insufficient resolution (fixed in `review-picture.ts`; see delivery report).
2. **Evidence contract** — `not_visible` accepted outage language that is not in-image occlusion (**SOURCE** gap in `not-visible-evidence.ts` only).

---

## Fixes (**SOURCE**)

| File | Change |
|------|--------|
| `src/qc/verdict-evidence.ts` | `reviewerDeliveryFailureEvidence`; `requestedViewMatchEvidenceAcceptable`; `validateSemanticEvidenceItem` |
| `src/qc/independent.ts` | Uses unified semantic evidence validation in `validateIndependentVerdict` |
| `plugin/eros/agents/qc-reviewer.md` | Instructs reviewer to open each picture; documents JPEG sizes |

### Rules (not weakened)

- Technical `fail` cannot be overridden (**unchanged**).
- Every **checkable** item still required once (**unchanged**).
- `not_visible` must explain **in-frame** occlusion/framing — not MCP/Claude render failures.
- `requested_view_match` **pass** requires orientation vocabulary (profile, front, back, three-quarter, screen-facing, etc.).
- `v2_simple` checklist items unchanged (**SOURCE**).

---

## Tests (**TEST**)

`tests/unit/verdict-evidence.test.ts`:

- Rejects “did not render” as `not_visible`.
- Requires orientation text for `requested_view_match` pass.

---

## Reproduce without paid calls

```bash
cd /devwork/harsha/super_agent
npm test -- tests/unit/verdict-evidence.test.ts
node --experimental-strip-types scripts/eros-existing-image-reqc-batch.ts --prepare --budget-authorized
```

Inspect `packetId` + `pictureDelivery` on any `ready` evaluation in the batch manifest (**DRY_RUN**).