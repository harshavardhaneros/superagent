/**
 * Rebuild fixtures/PRJ_1147_CALL/project.json from the world hand-off (fixed converter) and merge the
 * story-driven expression set (fixtures/PRJ_1147_CALL/expressions.story.json). Validates before writing.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { validateWorldBible } from "../../src/look/world-bible.ts";
import { loadWorldHandoffFromFile } from "../../src/look/world-handoff-io.ts";
import { handoffToProjectFixture } from "../../src/look/handoff-to-fixture.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { validateShotList } from "../../src/look/shot-list.ts";

const HANDOFF = "PRJ_1147_CALL-world-handoff-rev57.json";
const validation = loadWorldHandoffFromFile(HANDOFF);
if (!validation.ok || !validation.handoff) {
  console.error(validation.errors);
  process.exit(1);
}
const base = handoffToProjectFixture(validation.handoff, HANDOFF);
const story = JSON.parse(readFileSync("fixtures/PRJ_1147_CALL/expressions.story.json", "utf8")) as { expressions: unknown[] };
// Shot list: Rishi's step 6 output. Until it exists, fixtures/PRJ_1147_CALL/shotlist.json is the stand-in.
const shotlist = JSON.parse(readFileSync("fixtures/PRJ_1147_CALL/shotlist.json", "utf8")) as { shots: unknown[] };
const project = projectFixtureSchema.parse({ ...base, expressions: story.expressions, shots: shotlist.shots });
const issues = validateWorldBible(project);
if (issues.length) {
  console.error(JSON.stringify(issues, null, 2));
  process.exit(1);
}
const shotReport = validateShotList(project);
if (!shotReport.ok) {
  console.error(JSON.stringify(shotReport, null, 2));
  process.exit(1);
}
writeFileSync("fixtures/PRJ_1147_CALL/project.json", `${JSON.stringify(project, null, 2)}\n`);
console.log(JSON.stringify({
  characters: project.characters.map((c) => `${c.code}(${c.ageYears})`),
  costumes: project.costumes.length,
  props: project.props.length,
  locations: project.locations.length,
  scenes: project.scenes.length,
  expressions: project.expressions?.length,
  shots: shotReport.shots,
  storyboardFrames: shotReport.storyboardFrames,
  shotWarnings: shotReport.warnings.map((w) => `${w.shot}: ${w.message}`),
}));
