# Semantic reviewer failure analysis

This note explains the Phase 3 synthetic run. It does not change a verdict or enable production eligibility.

The run used `llama-mtmd-cli` on drawn pictures. Eight checklist rows were scored. Two matched the drawings. The pictures, prompts, and raw replies are in `docs/qc/QWEN3_VL_SEMANTIC_REVIEWER_TESTS.md`.

## Numeric item ids

The prompt asked for one JSON object whose `items` array copied every EROS id, and it printed those ids as a bullet list. Qwen3-VL answered with `"item": "1"` and a single object. That happened on the identity pair and again on the eyeline, prop, and expression group.

The application required the returned id to be one of the requested ids. `"1"` was rejected. The stored answer became `not_visible`. That rejection was correct. The failure was the contract: the model was asked to reproduce arbitrary identifiers, and it numbered the question instead.

The identity reply that was discarded had said the two pictures matched. The pictures were identical, so the visual judgment was usable and the id was not. The eyeline reply that was discarded said `pass`. The drawing had a lower pupil, no yellow rectangle, and a frown, so that `pass` was visually wrong as well as malformed.

Costume colour and person count were the rows where the model did copy the real ids. Those two answers matched the drawings. The same prompt sometimes produced ids and sometimes produced `"1"`. The format was unreliable even when the pictures were understood.

## Mark side

The mark-side reply was valid JSON and the id was `mark_side`. It was still wrong. The reference mark was on the viewer's right. The reviewed mark was on the viewer's left. The model said both marks were on the right and answered `pass`.

Three separate causes:

- Image presentation. The mark was about six pixels wide on a 160×200 drawing. After the 1024-token image budget, that speck is easy to miss or to place on the wrong side.
- Coordinate language. The checklist text says "own side". For a person facing the camera, anatomical left is screen-right. The prompt did not define screen-left and screen-right, and it did not say that those are different from the character's own left and right.
- Model judgment. The reply was confident (0.95) and described a side that was not in the reviewed picture. A confident wrong side is a visual error, not a JSON error.

An earlier run had also passed `--image` twice. That build keeps only the last file. Those results were discarded and are not the scores above. The wrong mark answer is from the rerun that sent both files in one comma-separated `--image` value.

## What was not an application bug

The validator did not turn a bad reply into a pass. Unknown ids, missing items, and short evidence already fail closed. Production eligibility stayed off. GPU memory did not move.

Costume and person count show that large, high-contrast differences (green versus blue, two figures versus one) were judged correctly when the JSON happened to use the real ids.

## Classification

| Failure | Class |
| --- | --- |
| `"item": "1"` | Response contract. The model was asked to copy ids. |
| Identity and eyeline rows discarded | Application validation, correctly, after the contract failure. |
| Mark side called a pass | Image presentation plus an undefined screen-side convention, then a wrong visual judgment. |
| Costume and person count | Accepted and correct. Large colour and count differences. |

The fix is to stop asking for ids, attach the checklist id in application code, define screen-left and screen-right, and score a larger set of drawings whose marks are large enough to see. A wrong visual answer must stay a miss. It must not be rewritten into a pass.
