# Aarav QC — reference implementation comparison

Compared archives:

- `superagent-v2multi-main.zip` (production QC v2 server rules and brief)
- `superagent-openspur-ours-main.zip` (older MCP `buildChecklist` unit tests)

This repo’s image-design workflow (`src/qc/checklist-v2.ts`, `review.ts`, `gemini-reviewer.ts`, `enforce.ts`) was aligned with the **mark / side / verdict** ideas from v2, not with video, sound, scene, or film-level QC from v2multi.

## Mark representation

| Topic | v2multi (`qc-v2-brief.md`, `qc-checklist.ts`) | openspur | super_agent (this repo) |
| --- | --- | --- | --- |
| Mark items | `check: 'mark'` with `side: 'own_left' \| 'own_right'` on `QcItem` | Shot-level blocking, not character marks in the sampled test | Single design item `mark_side` with `expected` text from character card (`own right eyebrow`) |
| Wording | Facts use **character own-side** in checklist text (“own LEFT hand”) | N/A in sample | Expected string + reviewer instructions use **own-side** and **screen-side when facing camera** |
| Must | `must: true` for marks with side | Blocking `must: true` | `mustPass: true` for `mark_side` unchanged |

## Own-side vs screen-side evidence

| Topic | v2multi (`qc-verdict.ts`) | super_agent |
| --- | --- | --- |
| Validation | Regex `SCREEN_SIDE` and `OWN_SIDE` on each answer’s `evidence`; side-related items must speak in both frames | `mark-evidence.ts` `markSideEvidenceAcceptable()`: pass/fail require both screen and own terms; `not_visible` requires orientation/visibility reason |
| Conclusion | Server cannot see pixels; refuses malformed reviews | Same pattern post-model: `gemini-reviewer.ts` rejects weak `mark_side` evidence before recording |

## `not_visible`

| Topic | v2multi | super_agent |
| --- | --- | --- |
| Allowed on mandatory items | Yes, as a first-class `QcResult` | Yes; `verdictFrom` treats **must-pass + not_visible → overall fail** (asset stays blocked) |
| Treated as pass | No | No — not relaxed for Aarav |

## Verdict derivation

| Topic | v2multi | super_agent |
| --- | --- | --- |
| Hard failures | `hardFailures()`: failed `must`, any item with `side`, technical over limit | `verdictFrom()`: any **mustPass** with `fail` or `not_visible` → `fail` |
| Non-required fail | Can be `fix` / soft depending on gate | Design checklist: only `colour_match` is optional; other identity rows are must-pass at design stage |
| Prompt in packet | Explicitly forbidden in `get_qc_packet` pictures/instructions | `assertPromptAbsent` on reviewer packet; generation `prompt.txt` not attached |

## Missing / not checkable facts

| Topic | v2multi | super_agent |
| --- | --- | --- |
| Representation | `checkable: false`, `why_not` on item | `checkable: false`, `unavailableReason`; mandatory gap → `needs_person` workflow |
| Skip item | Never skipped | Same: unanswered checkable items block a clean verdict |

## QC evidence / images

| Topic | v2multi (take/frame) | super_agent (character design) |
| --- | --- | --- |
| Images | Contact sheet, key frames, references (~512–1024 px) | Full target image + **SCREEN-LEFT** / **SCREEN-RIGHT** eyebrow crops (`face-crops.ts`) |
| References | Character face sheet at design+ | Optional approved references + **character card summary** (`character-card.ts`); no generation prompt |
| Focus for mark | General mark check | Explicit eyebrow-region inspection in reviewer instructions |

## openspur note

The extracted `checklist.test.ts` only asserts **blocking** questions from shot `ff_desc` (e.g. Second Cup stall geometry). It does not define mark-side semantics; it confirms the older stack used per-shot `must` items built from plan text. No behaviour from that test was copied into the Aarav image-design path.

## Deliberately not imported

- Scene/film QC checks (`look_jump`, `axis`, `loudness`, etc.)
- CP3/CP4 checkpoint reopen and `request_id` conflict handling
- Face-embedding scorer (v2 brief defers to reviewer; this repo uses Gemini vision only)

## Outcome for Aarav correction

Reference implementations **support** keeping `mark_side` mandatory, requiring dual side vocabulary in evidence, and failing closed on `not_visible` for must-pass marks. This correction added crops, card context, and evidence validation — **without** setting `mark_side.mustPass` to false or rewriting stored `qc.json` rows.