# Prompt engineering

Recipe version **1.0.0** lives in `src/prompts/recipes.ts`. Prompts are assembled from the project fixture and the film style string. They are prose, not keyword lists.

Every recipe records purpose, references, aspect ratio, what must change, what must stay, and the QC items. The sixteen ids are:

`character_face`, `character_full_body`, `character_reference_sheet`, `expression_set`, `costume_design`, `costume_edit`, `prop_design`, `prop_reference_sheet`, `location_design`, `location_reference_sheet`, `scene_key`, `storyboard_frame`, `keyframe_first`, `keyframe_middle`, `keyframe_last`, `frame_patch`.

## Reference wording

When images are attached, the prompt starts with `Image N is ...` and states the job of that image: identity, costume, location, prop, storyboard, or take frame. The same order is the order of bytes sent to Nano Banana.

## Sides

Marks and accessories are stored on the character’s own side. A front view says where that side appears on screen. Own-left is screen-right when the person faces the camera. Own-right is screen-left.

## Location versus scene key

A location design is one photograph of the empty room in neutral light. The prompt forbids sheet, grid, and collage language so later frames do not copy panels. A scene key names Image 1 as that location and changes only time of day, practicals, direction, and colour.

## Edits

Costume edits and frame patches name Image 1 as the base, state the single change, and say that everything else stays.

## Style

`filmStyle.vocabulary` is copied into every recipe for that project. `filmStyle.forbid` is added as a short exclusion line.

## Example

The Mira face recipe, given `fixtures/first-light-demo/project.json`, asks for a 27-year-old Indian woman with a small mole on her own left cheek, appearing on screen-right because she faces the camera, on a grey background, 3:4, alone, in the project’s photographic style.

## Versioning

Bump `RECIPE_VERSION` when wording changes so asset records show which prompt produced them. Do not silently rewrite history for an already saved asset.
