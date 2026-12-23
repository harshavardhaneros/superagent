---
name: qc-judgement
description: Rules for judging one EROS image QC packet. Covers packet binding, the per-task rule files (design, reference view, expression, costume, prop, location, scene key, storyboard frame, keyframe), and how checklist answers become pass, fail, fix or needs_person. not_visible never becomes pass. A pass does not write approval by itself.
---

# qc-judgement

## Trigger

You are `qc-reviewer` and `get_qc_packet` has returned a packet for one image asset. Load this skill, then the task's rule file from the table below.

The server builds one packet per image asset from approved facts, approved references, CPU measurements, World Bible context, and the generated image. The reviewer answers that packet. The generation prompt is not part of the packet.

`get_qc_packet` returns **`world_bible`** (character card slice) and **`world_bible_qc`** (stage-specific requirements: requested deliverable, relevant character/costume/prop/location/scene fields, evaluation dimensions, provenance). Use those fields to decide what actually applies to this image. Do not invent requirements that are absent from `world_bible_qc` or the checklist `expected` text. Do not fail an expression image for costume details that were not part of the expression request.

A recorded fixture can exercise the verdict validator in tests. It is not evidence that a vision model saw the image.

A side item (`mark_side`, `screen_side`, or a fact that names the character's own left or right) cannot pass or fail unless the evidence names the screen side and the character's own side. Example: "The mark is screen-right; she faces the camera, so it is her own left." If that cannot be seen, the answer is `not_visible`. A measured technical failure cannot be answered `pass`.

Judge each checklist item on its own evidence.

- `pass` means every required check was actually seen and passed.
- `fail` means a required check clearly failed.
- `not_visible` means the image or the reference needed for that check could not be inspected. A required `not_visible` blocks a pass: the server records `fail` when the project's approval gate is `g1_only` (people review only at G1) and `needs_person` otherwise.
- `needs_person` means the check is ambiguous, low confidence, or needs a human decision.
- A required pass below 0.6 confidence is never a pass: the server treats it like a required `not_visible`.
- Technical success alone does not approve the asset.

The reviewer does not receive the generation prompt. `sawGenerationPrompt` stays false. Pixel measurements are support only. They do not become a semantic pass or fail. If no vision model is connected, semantic items stay `not_visible`.



New `qc.json` reports record `checklistVersion` and `taskType`. Historical evaluations are never rewritten.

Applicability answers: `pass`, `fail`, `not_visible`, `not_applicable` (see `src/qc/applicability.ts`). Do not treat `not_visible` as `not_applicable`. Lenient policy: harmless rendering variation passes; genuine wrong identity, task, or story-day facts fail.

## Steps

### 1. Packet binding (check first, every task)

A packet is about **one** entity: the target's own `entityCode`. Before judging pixels, confirm that the packet describes that entity:

- `world_bible_qc` costume/prop/location/scene `code` equals the target's `entityCode`. A costume's character row names that costume's wearer. A scene key's rows name only codes listed on that scene card.
- Every checklist row's `source` (for example `costume DOCTOR_LOOK_01`) cites only those codes.

If a row describes a **different** entity (another character's look, another prop, the project's first location), the packet is mis-bound. That is a server defect, not an image defect:

- Do **not** answer `fail` on the image for that row. Answer `not_visible` with evidence starting `PACKET_BINDING_MISMATCH:`. Name both codes, and say what the image shows. The overall result becomes `needs_person`.
- Call `record_qc_miss` with the target, the row, and both codes, if the tool is available.

The server also refuses to build mis-bound packets. This rule is the second line of defence.

### 2. Task rules (read the one file for this packet's task)

`get_qc_packet` returns `review_rules`: the common rules plus **only** the rule file for this packet's `task_type`. Follow those. The same files are here:

| `task_type` | Checklist version | Rule file |
| --- | --- | --- |
| `character_design` | `character_design_v2_simple` / `character_design_opus_reqc_v1` | `references/tasks/character_design.md` |
| `character_reference_view` | `reference_view_v2_simple` | `references/tasks/character_reference_view.md` |
| `character_expression` | `v2_simple` | `references/tasks/character_expression.md` |
| `character_costume` | `costume_v1` | `references/tasks/character_costume.md` |
| `prop` | `prop_v1` | `references/tasks/prop.md` |
| `location` | `location_v1` | `references/tasks/location.md` |
| `scene_key` | `scene_key_v1` | `references/tasks/scene_key.md` |
| `storyboard_frame` | `storyboard_v1` | `references/tasks/storyboard_frame.md` |
| `keyframe` | `keyframe_v1` | `references/tasks/keyframe.md` |

Never apply another task's rules. For example, do not use costume rules on an expression, or reference-view orientation rules on a prop.

### 3. Answer every row with the mandatory explanation schema (server-validated)

For every checklist `item` you answer, your `evidence` field must behave like this structured record (embed in prose in `evidence`; the server enforces length and specificity):

| Field | Source |
| --- | --- |
| `criterion_id` | Checklist `item` id |
| `requirement_source` | Checklist `source` / `world_bible_qc` field |
| `expected` | Checklist `expected` text |
| `observed` | What you actually see in target/reference images |
| `status` | `pass` / `fail` / `not_visible` / `needs_person` |
| `evidence` | Same as this explanation body |
| `reason` | Why `status` follows from expected vs observed |

- **PASS:** State expected requirement, what is visible, and why they match (no generic “looks good”).
- **FAIL:** Name the exact mismatch between expected and observed.
- **not_visible / needs_person:** Say which view or reference is missing and why a reliable decision is impossible.
- Overall verdict must follow mandatory criterion results; do not contradict individual answers.

## Rules

For every stage, treat each checklist `item` as a criterion: expected requirement → observed evidence → pass / fail / not_visible / not_applicable. Overall verdict follows mandatory items only.

Repair ladder (server policy, only after **actionable** definitive failures):

1. Initial generation.
2. First **targeted** regeneration (`buildTargetedRepairPrompt`).
3. Final targeted regeneration when attempts remain (max **3** total attempts per asset).
4. Stop: `needs_person` (per-asset approval) or failed with evidence (`g1_only`). No further automatic spend.

Identical prompt retry is disabled (`targetedRegenOnly`). Region patch is not claimed when Nano Banana performs full-frame regeneration.

A lost or ambiguous provider response skips the ladder. Attempt and budget limits still apply. Do not start a repair call from a QC evaluation.

## Example

A packet for `ast_ece687fa` (task `storyboard_frame`, target `SH002_01`):
1. Check binding: the target is shot `SH002_01`; references are labelled `reference:MEERA:front:…`, `reference:ANANYA:front:…` and `reference:SC002:scene_key:…`.
2. Load `references/tasks/storyboard_frame.md`.
3. Judge each person only against their own labelled views.
4. `storyboard_shot_size`: pass, 0.9 — "Both are cut at the waist; medium two-shot."
5. `colour_match` is measured by the server against the scene key; do not overrule a measured failure.
6. Record the verdict. The server recomputes it from the answers and refuses any that contradict them.

## Failure

- The packet's target does not match the image (wrong person, wrong shot): answer `not_visible` with the mismatch, and record it as a QC miss. Never judge a different entity.
- A tool call fails or the picture does not load: stop and report it. Do not answer from memory or from the file name.
- Your verdict contradicts your own answers: the server refuses it. Fix the answers; do not force the verdict.
