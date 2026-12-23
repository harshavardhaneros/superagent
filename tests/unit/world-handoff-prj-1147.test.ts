import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { handoffToProjectFixture } from "../../src/look/handoff-to-fixture.ts";
import { buildImageDeliverableManifest, manifestSummary } from "../../src/look/handoff-manifest.ts";
import { loadWorldHandoffFromFile } from "../../src/look/world-handoff-io.ts";
import { validateWorldBible } from "../../src/look/world-bible.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";

test("PRJ_1147_CALL hand-off parses WorldHandoff contract", () => {
  const result = loadWorldHandoffFromFile("PRJ_1147_CALL-world-handoff-rev57.json");
  assert.equal(result.ok, true);
  assert.equal(result.handoff?.handoff_id, "928b7763-ce89-4104-8ec5-cc555f73b2a0");
  assert.equal(result.handoff?.bible_rev, 57);
});

test("hand-off adapter builds fixture without expressions", () => {
  const handoff = loadWorldHandoffFromFile("PRJ_1147_CALL-world-handoff-rev57.json").handoff!;
  const project = projectFixtureSchema.parse(handoffToProjectFixture(handoff, "PRJ_1147_CALL-world-handoff-rev57.json"));
  assert.equal(project.projectId, "PRJ_1147_CALL");
  assert.equal(validateWorldBible(project).length, 0);
  assert.equal(project.expressions, undefined);
  const summary = manifestSummary(buildImageDeliverableManifest(handoff, project, "PRJ_1147_CALL-world-handoff-rev57.json"));
  assert.equal(summary.A_design, 8);
  assert.equal(summary.F_scene_key, 12);
  assert.equal(summary.B_reference_view, 32);
});