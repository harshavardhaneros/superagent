---
description: Draw storyboard frames for the shots the shot list marks needsImage (all, or one shot code), with Opus QC. Requires a shot list that passed shot-list QC and accepted references. Paid; do not approve the results.
---

# generate-storyboard

Draw the frames the shot list marks, or one shot:

`EROS_OUTPUT_ROOT=<run root> node --experimental-strip-types scripts/production/run.ts --confirm-paid --fixture fixtures/<PROJECT>/project.json --stage storyboard [--only SH004_02]`

- The shot list is checked first (`validateShotList`); a failing shot list draws nothing.
- Frames that are not match cuts are drawn first, then match cuts.
- Each frame gets independent QC (`storyboard_frame`, `storyboard_v1`) and at most 3 attempts.
- Before G1 is locked, the frames are labelled pre-G1 trial frames.
