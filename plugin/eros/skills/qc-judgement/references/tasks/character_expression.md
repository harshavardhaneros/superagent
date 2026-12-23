# Task: character_expression (`v2_simple`)

**Expression set (`v2_simple` pipeline):** Only two mandatory semantic checks:

1. `character_identity` — same person as the approved reference (identity wrong → fail; cannot tell → `not_visible`).
2. `requested_expression_present` — the assigned emotion is visibly communicated (angry/happy/sad/surprised/neutral overall read).

Do **not** fail expression QC for tears vs no-tears, brow angle, mouth open/closed, or other micro-features unless the owner explicitly encoded that as a separate requirement. Historical evaluations stored with `expression_eyes` / `expression_mouth` rows used checklist version `v1_detailed`; keep those verdicts separate from new `v2_simple` runs (`checklistVersion` on the qc report).

**Distinct from neutral (applies to every non-neutral expression, including low-intensity ones).** Compare the target with the neutral reference. If a viewer could not tell the two apart at a glance — same brows, same lids, same mouth — `requested_expression_present` is `fail`, whatever the label's intensity. "Subtle but visible" passes; "close to the neutral reference" does not. Judge every subtle label by this same test, so compassionate, reassuring, weary, guarded, resolved and watchful are held to one standard.

Expression images are judged against the **assigned** expression label, not unrelated emotions or wide-shot framing rules.
