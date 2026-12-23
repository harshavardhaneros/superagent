---
description: Shared driver for the whole film (Rishi, Harsha and Charith modules). Runs each module's next step for the project and resumes where it stopped. Usage /eros:make-film <PROJECT>
argument-hint: <PROJECT>
---

# /eros:make-film

Harsha doc A: "/eros:make-film <PROJECT> drives the whole film; running it again resumes."

For `$ARGUMENTS`, read `/eros:status`. Then run the first stage that is not done.

| Stage | Owner | Runs |
|---|---|---|
| World bible, shot list (step 6) | Rishi | Rishi's module. For now `shot-planner` writes a stand-in only for testing. |
| Look development to G1 | Harsha | `/eros:looks $ARGUMENTS` |
| G1 | a person in Studio | Stop and wait. |
| Storyboard frames, keyframes | Harsha | `/eros:generate-storyboard`, then `/eros:generate-keyframes` for Charith's requests |
| Elements, video, sound, edit, G2/G3 | Charith | Charith's module |

Stop at every gate, and at the first blocked step, with the reason. Never approve a gate. Never skip a QC failure.
