---
description: Look development for one project up to G1 - character designs, reference views, expressions, costumes, props, locations and scene keys - in the order the server enforces, then report what is ready for G1. Running it again resumes. Usage /eros:looks <PROJECT>
argument-hint: <PROJECT>
---

# /eros:looks

Harsha doc D.2: "/eros:looks <PROJECT> (look development up to G1)".

Run look development for `$ARGUMENTS`. Delegate each step to its agent through `image-production-coordinator`. Never generate an image yourself.

1. `character-designer`: a design per character (three options for hero characters), then Claude's recommendation with reasons.
2. `reference-sheet-maker`: front, three-quarter, profile and back views from the chosen design.
3. `expression-maker`: the story-driven expressions.
4. `costume-designer`: one costume per look, worn on the accepted views.
5. `prop-designer`: one reference per key prop. The server refuses until every costume passes.
6. `location-scene-designer`: location designs (after every prop passes), then one scene key per scene.

Every picture goes to `qc-reviewer` (Opus) before it counts. Stop at G1: list what passed, what failed after 3 attempts with the QC evidence, and the spend (`npm run eros -- costs`). G1 is a person's decision in Studio; never mark it yourself.

A step whose inputs are not ready is reported as blocked, with the code that is missing. A paid call needs `--confirm-paid`. A lost provider response is never resent.
