# QC miss classification

The 49 recorded calibration rows in `runtime/llama-cpp-cpu/calibration-raw.jsonl` are unchanged. A miss below is a row whose answer did not match the drawing. None of these rows is a production QC pass.

| Miss | Cause | Why |
| --- | --- | --- |
| `mark-both`, `mark-absent`, `mark-mirror`, `mark-obscured`, `mark-tiny`, and the legacy mark rows answered `pass` | Reviewer judgment | The checklist item `mark_side` exists. The pictures show a different side, no mark, a mirror, a cover, or a speck. The model still answered `pass`. |
| `mark-rotate` and `mark-tiny` answered `fail` when the drawing is not a reliable side | Reviewer judgment | The honest answer is `not_visible`. The server already refuses to turn `not_visible` into a pass. |
| `id-hair`, `id-skin`, `id-empty`, `id-both-different` answered `pass` | Reviewer judgment | Identity items are on the checklist. The drawings differ in hair, skin, or have no person. |
| `id-covered` and `costume-covered` answered `fail` instead of `not_visible` | Reviewer judgment | The covered region was not visible. That is not a measured technical miss. |
| `people-none` and `people-covered` | Reviewer judgment | Person count was visible as none, or the face was covered. The item exists. |
| `costume-empty` answered `pass` | Reviewer judgment | No shirt was drawn. |
| `prop-missing` answered `not_visible` | Reviewer judgment | The reference rectangle was absent from the reviewed picture, which is a visible `fail`, not an unseen fact. |
| Earlier `"item": "1"` replies | Reviewer contract | The application now attaches the checklist id. Those discarded replies were not stored as passes. |

No miss in this set is a missing checklist item or a missing CPU measurement. The server change that follows is validation: a side answer must name screen side and the character's own side, and a failed technical measurement cannot be passed. The Qwen replies themselves stay as recorded.
