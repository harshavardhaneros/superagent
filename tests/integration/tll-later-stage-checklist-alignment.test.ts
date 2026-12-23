import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildImageChecklist } from "../../src/qc/checklist-v2.ts";
import { CHECKLIST_VERSION_COSTUME, CHECKLIST_VERSION_PROP, CHECKLIST_VERSION_LOCATION, CHECKLIST_VERSION_SCENE_KEY } from "../../src/qc/task-qc-registry.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { mockSemanticPassAnswers } from "../helpers/v2-simple-semantic-mock.ts";
import { semanticItems } from "../../src/qc/semantic-reviewer.ts";

const tll = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const shot = tll.shots.find((s) => s.code === "SCENE_01_SH010")!;

function semanticRows(deliverableType: string, extra: Parameters<typeof buildImageChecklist>[0] = {}) {
  const checklist = buildImageChecklist({
    deliverableType: deliverableType as "costume_reference",
    project: tll,
    entityCode: "KAVYA_DAY_01",
    shotCode: shot.code,
    references: [],
    ...extra,
  });
  return semanticItems(checklist);
}

test("later-stage checklist versions match registry constants", () => {
  assert.ok(semanticRows("costume_reference").some((row) => row.source.includes("KAVYA_DAY_01")));
  assert.equal(CHECKLIST_VERSION_COSTUME, "costume_v1");
  assert.equal(CHECKLIST_VERSION_PROP, "prop_v1");
  assert.equal(CHECKLIST_VERSION_LOCATION, "location_v1");
  assert.equal(CHECKLIST_VERSION_SCENE_KEY, "scene_key_v1");
});

test("storyboard_v1 rows are composition-heavy versus v2_simple look-dev", () => {
  const storyboard = semanticItems(
    buildImageChecklist({
      deliverableType: "storyboard_frame",
      project: tll,
      entityCode: shot.code,
      shotCode: shot.code,
      references: [{ assetId: "ref_scene", role: "scene_key", sha256: "a".repeat(64), entityCode: "SCENE_01" }],
    }),
  );
  const design = semanticItems(
    buildImageChecklist({
      deliverableType: "character_design",
      project: tll,
      entityCode: "CHAR_KAVYA",
      references: [],
    }),
  );
  assert.ok(storyboard.length > design.length);
  assert.ok(storyboard.some((row) => row.item === "storyboard_eyeline"));
  assert.ok(design.some((row) => row.item === "character_traits_and_marks"));
  mockSemanticPassAnswers(storyboard);
});

test("costume_v1 and prop_v1 items are checkable with bible text (v2_simple-aligned density)", () => {
  const costume = semanticRows("costume_reference", { entityCode: "KAVYA_DAY_01" });
  const prop = semanticRows("prop_reference", { entityCode: "PROP_001" });
  assert.ok(costume.every((row) => row.checkable || row.unavailableReason));
  assert.ok(prop.every((row) => row.checkable || row.unavailableReason));
  assert.ok(costume.filter((row) => row.mustPass).length >= 2);
  assert.ok(prop.filter((row) => row.mustPass).length >= 2);
});