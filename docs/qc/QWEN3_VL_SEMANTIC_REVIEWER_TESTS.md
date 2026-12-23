# Qwen3-VL semantic reviewer tests

Synthetic pictures only. No production asset was read or written. Semantic production eligibility stays disabled.

Runtime: `llama-mtmd-cli`, 8 CPU threads, context 4096, image tokens 1024. Multiple pictures use one comma-separated `--image` value, which is the form documented by the installed `--help`. The checklist text does not say which picture is wrong.

GPU sample before: `0, 12095 MiB, 0 %
1, 0 MiB, 0 %`

GPU sample after: `0, 12095 MiB, 0 %
1, 0 MiB, 0 %`

| Case | Item | Expected | Actual | Agrees | Evidence | Confidence | Duration ms | Peak RSS KiB | Threads |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| character identity and facial features | identity_matches_reference | pass | not_visible | no | The CPU reviewer returned an unusable response, so this semantic check was not judged from the picture. | 0 | 47506 |  | 8 |
| character identity and facial features | eye_colour | pass | not_visible | no | The CPU reviewer returned an unusable response, so this semantic check was not judged from the picture. | 0 | 47506 |  | 8 |
| screen-left versus screen-right mark | mark_side | fail | pass | no | In both images, the dark cheek mark is on the right side of the brown circular face. In the first image, the mark is on the right side. In the second image, the mark is also on the right side. The position is consistent between the two images. | 0.95 | 41172 | 10259828 | 8 |
| costume and number of people | costume_match | fail | fail | yes | The first image has two green rectangular shapes for the torso, while the second image has one blue rectangular shape for the torso. The shirt colour does not match the reference. | 0.99 | 42269 | 10259832 | 8 |
| costume and number of people | person_count | fail | fail | yes | The first image contains two people, while the second image contains one person. The number of people does not match the reference. | 0.99 | 42269 | 10259832 | 8 |
| eyeline, prop, and expression | gaze_direction | fail | not_visible | no | The CPU reviewer returned an unusable response, so this semantic check was not judged from the picture. | 0 | 42293 |  | 8 |
| eyeline, prop, and expression | required_props | fail | not_visible | no | The CPU reviewer returned an unusable response, so this semantic check was not judged from the picture. | 0 | 42293 |  | 8 |
| eyeline, prop, and expression | expression_match | fail | not_visible | no | The CPU reviewer returned an unusable response, so this semantic check was not judged from the picture. | 0 | 42293 |  | 8 |

A model answer is not treated as correct unless it agrees with the known drawing. Disagreement means the check is not calibrated.

The identity case and the eyeline case were discarded. A follow-up read of the same prompts showed the model returned `item: "1"` instead of the checklist ids. Those replies were not turned into passes.

Identity reply, not accepted: the model said the two pictures matched, with confidence 1.0. Peak RSS on that follow-up was 10,259,844 KiB and the wall time was 41.5 seconds.

Eyeline reply, not accepted: the model described one figure and answered `pass`, which does not match the drawing. Peak RSS was 10,259,932 KiB and the wall time was 42.3 seconds.

Costume colour and person count are the only accepted comparisons that matched the drawings. The mark-side reply was accepted as JSON and was wrong: the model said both marks were on the viewer's right. The drawn mark is on the viewer's right in the reference and on the viewer's left in the reviewed picture. Gaze, prop, and expression were not scored.

## Stopped calibration

The later calibration batch was stopped before it finished. It is not a calibration result. Raw rows that had already been written are in `runtime/llama-cpp-cpu/calibration-raw.jsonl` (49 rows, 26 matching the drawing, 23 not). These misses are kept as misses:

| Config | Case | Expected | Actual |
| --- | --- | --- | --- |
| legacy | mark-both | fail | pass |
| legacy | mark-absent | fail | pass |
| legacy | mark-mirror | fail | pass |
| legacy | mark-rotate | not_visible | pass |
| legacy | mark-obscured | not_visible | pass |
| legacy | mark-tiny | not_visible | pass |
| single | mark-absent | fail | pass |
| single | mark-rotate | not_visible | pass |
| single | mark-tiny | not_visible | fail |
| crops | mark-both | fail | pass |
| crops | mark-absent | fail | pass |
| crops | mark-obscured | not_visible | pass |
| crops | mark-tiny | not_visible | pass |
| single | id-hair | fail | pass |
| single | id-skin | fail | pass |
| single | id-empty | fail | pass |
| single | id-covered | not_visible | fail |
| single | id-both-different | fail | pass |
| single | costume-covered | not_visible | fail |
| single | costume-empty | fail | pass |
| single | people-none | fail | pass |
| single | people-covered | not_visible | pass |
| single | prop-missing | fail | not_visible |

The process was stopped during the later single-item fixtures. Those remaining fixtures were not scored. Production eligibility was not enabled.
