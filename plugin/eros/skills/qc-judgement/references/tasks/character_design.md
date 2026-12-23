# Task: character_design

**Character design (`character_design_v2_simple`):** Two mandatory semantic checks:

1. `design_matches_character_brief` — overall identity and bible traits (marks when visible); harmless pose/lighting/neutral-plate variation is not a fail.
2. `no_major_visual_defects` — unusable anatomy, corruption, or multi-face defects only.

**Character design (`character_design_opus_reqc_v1`, full 25 re-QC):** Two mandatory semantic checks:

1. `character_traits_and_marks` — required brief traits and distinguishing marks only where framing allows inspection; do not invent requirements.
2. `character_design_consistency` — same character identity per the brief; major unusable defects fail here; not subjective aesthetics.

Do **not** split the same bible fact across many micro-rows. Do **not** require full cinematic colour grade on neutral design plates. Deterministic technical checks (including `no_watermark`) are separate; a semantic pass with technical fail is still overall `fail`.

## Designs made from user uploads (`identity_matches_upload`)

A design can be made from photos the user uploaded of their own actor. These carry the label `reference:<CODE>:user_upload:<id>` and are approved by the person who gave consent.

1. `identity_matches_upload` is **must-pass**. Compare the design with every upload: face shape, eyes, nose, mouth, brows, skin tone, hairline and hair. It fails when the result looks like a different person, a look-alike, beautified, slimmed, aged or de-aged.
2. Where an upload and the card disagree on a face fact (for example, the card says straight hair and the photos show curls), the **upload wins**. Note the difference in the evidence, but do not fail `design_matches_character_brief` for it.
3. Background, framing and light are expected to differ from the uploads. Never fail a row for that.
