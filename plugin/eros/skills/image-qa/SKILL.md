---
name: image-qa
description: The image QA system as a whole - numbers by code, the independent Opus checklist review, verdict rules, the capped repair ladder, and QC calibration with seeded flaws. Use to understand or change how pictures are judged; the per-image judging rules for the reviewer are in qc-judgement. Never reads the generation prompt.
---

# image-qa

Harsha doc WP5 and D.1 item 10: "Numbers by code, independent QC by checklist, and a capped repair loop."

## Trigger

You are changing a checklist, a verdict rule or the repair ladder, or explaining why a picture passed or failed.

## Steps (what happens to every picture)

1. **Numbers by code** (`qc/technical-v2.ts`):
   - decodes;
   - aspect ratio per deliverable (`expectedAspectRatioForDeliverable`);
   - not blank;
   - margin text and corner watermark (advisory on photographic frames);
   - colour distance to the attached scene key (40 RGB units).
2. **Checklist** (`qc/checklist-v2.ts` with the per-task builders). Expected values come from the world bible and the shot list, never from the prompt. A blank or TBD fact stays on the list as not checkable.
3. **Packet** (`qc/get-qc-packet-for-asset.ts`):
   - the picture, the references labelled with their owner code, face crops, the checklist;
   - world-bible context and the task's rule file only.
   The prompt is proven absent.
4. **Review:** `qc-reviewer` (Claude Opus) answers every row with evidence and confidence (`Skill(eros:qc-judgement)`). The server validates the answers and recomputes the verdict.
5. **Verdict:**
   - a must-pass `fail` → fail;
   - a must-pass `not_visible`, or a must-pass pass below 0.6 confidence → fail under `g1_only`, otherwise needs_person;
   - an optional fail → fix;
   - otherwise pass.
6. **Repair ladder** (`qc/repair-ladder.ts`, `workflows/run.ts`):
   - at most 3 attempts per picture;
   - targeted corrections;
   - then stop with the evidence.
   A lost response is never retried.

## Rules

- A QC pass is not an approval. Only G1 needs a person (`lookDevApprovalGate: g1_only`).
- Each task has its own rule file. A storyboard frame is never judged with character-design rules.
- Cost is tracked per picture: generation in `provider_calls.json`, Opus in `qc-cost-ledger.jsonl`.

## Task types

`character_design`, `character_reference_view`, `character_expression`, `character_costume`, `prop`, `location`, `scene_key`, `storyboard_frame`, `keyframe`. See the table in `qc-judgement`.

## Calibration (doc section F)

Run a seeded-flaw set before trusting QC on a new film: mirrored mark, costume swap, wrong eyeline, a warm shot among cool ones, extra person, burned-in subtitles, an older-looking child. The target is at least 85% caught and at most 15% false fails. This is not built yet.

## Example

`SH002_01` attempt 2 was first recorded as fail: `colour_match` came back `not_visible` because the packet had no scene-key measurement. After the fix, the server measured 4.8 RGB units against the SC002 key, so the row passed and the re-QC verdict was pass. The lesson: a required measurement that never ran is a bug, not a verdict.

## Failure

- Reviewer answers that contradict their own verdict, or packets bound to the wrong entity: refused by the server, recorded, and the item becomes not_visible.
- Every attempt fails: the picture stays failed, and the stages after it stay blocked.
