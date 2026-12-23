import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { buildImageChecklist } from "../../apps/production/src/qc/checklist-v2.ts";
import {
  assertChecklistBoundToAsset,
  expectedAspectRatioForDeliverable,
  QcEntityBindingError,
} from "../../apps/production/src/qc/entity-binding.ts";
import { reviewRulesForTask } from "../../apps/production/src/qc/review-rules.ts";
import { resolveTaskQcMetadata } from "../../apps/production/src/qc/task-qc-registry.ts";
import { projectFixtureSchema } from "../../apps/production/src/schemas.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/PRJ_1147_CALL/project.json", "utf8")));

function semantic(deliverableType: Parameters<typeof buildImageChecklist>[0]["deliverableType"], entityCode: string) {
  return buildImageChecklist({ deliverableType, project, entityCode, references: [] }).filter((row) => row.kind !== "technical");
}

describe("QC checklist is bound to the asset's own entity", () => {
  it("every costume is judged against its own look, never the first costume", () => {
    for (const costume of project.costumes) {
      const rows = semantic("costume_reference", costume.code);
      const story = rows.find((row) => row.item === "costume_story_day")!;
      assert.equal(story.source, `costume ${costume.code}`);
      assert.ok(story.expected.includes(costume.garments[0]!.slice(0, 20)));
      assertChecklistBoundToAsset({ project, asset: { assetId: "t", deliverableType: "costume_reference", entityCode: costume.code }, checklist: rows });
    }
  });

  it("doctor costume expects a doctor's coat, not Ananya's kurta (2026-12-21 regression)", () => {
    const rows = semantic("costume_reference", "DOCTOR_LOOK_01");
    const garments = rows.find((row) => row.item === "costume_fabric_colour_garments")!;
    assert.match(garments.expected, /doctor's coat/);
    assert.doesNotMatch(garments.expected, /kurta/);
    assert.equal(rows.find((row) => row.item === "costume_character_identity")!.expected, "DOCTOR");
  });

  it("refuses a doctor packet carrying ANANYA_LOOK_01 rows", () => {
    const wrong = semantic("costume_reference", "ANANYA_LOOK_01");
    assert.throws(
      () => assertChecklistBoundToAsset({ project, asset: { assetId: "ast_doc", deliverableType: "costume_reference", entityCode: "DOCTOR_LOOK_01" }, checklist: wrong }),
      QcEntityBindingError,
    );
  });

  it("every prop is judged as itself; a phone packet with laptop rows is refused", () => {
    for (const prop of project.props) {
      const rows = semantic("prop_reference", prop.code);
      assert.equal(rows.find((row) => row.item === "prop_object_design")!.source, `prop ${prop.code}`);
    }
    assert.throws(
      () => assertChecklistBoundToAsset({ project, asset: { assetId: "ast_phone", deliverableType: "prop_reference", entityCode: "PROP_ANANYA_PHONE" }, checklist: semantic("prop_reference", "PROP_ANANYA_LAPTOP") }),
      QcEntityBindingError,
    );
  });

  it("scene key without a shot binds its location and checks an empty set, not the scene cast", () => {
    const scene = project.scenes!.find((entry) => entry.code === "SC007")!;
    const rows = semantic("scene_key", "SC007");
    assert.equal(rows.find((row) => row.item === "scene_key_location")!.source, `location ${scene.locationCode}`);
    // The scene-key recipe says "Nobody is present": the cast must not be required.
    assert.equal(rows.find((row) => row.item === "scene_key_character_presence")!.mustPass, false);
    assert.equal(rows.find((row) => row.item === "scene_key_no_people")!.mustPass, true);
    assertChecklistBoundToAsset({ project, asset: { assetId: "t", deliverableType: "scene_key", entityCode: "SC007" }, checklist: rows });
  });

  it("frame shape follows the deliverable, not a portrait default", () => {
    assert.equal(expectedAspectRatioForDeliverable("prop_reference"), "1:1");
    assert.equal(expectedAspectRatioForDeliverable("location_design"), "16:9");
    assert.equal(expectedAspectRatioForDeliverable("scene_key"), "16:9");
    assert.equal(expectedAspectRatioForDeliverable("costume_reference"), "3:4");
  });
});

describe("reviewer receives only its own task's rules", () => {
  it("each task type has a rule file and it is the only task file delivered", () => {
    const types = ["character_design", "character_reference_sheet", "expression_set", "costume_reference", "prop_reference", "location_design", "scene_key"] as const;
    for (const type of types) {
      const { taskType } = resolveTaskQcMetadata(type);
      const rules = reviewRulesForTask(taskType);
      assert.match(rules.task, new RegExp(`^# Task: ${taskType}`));
      assert.match(rules.common, /Packet binding/);
    }
    assert.doesNotMatch(reviewRulesForTask("prop").task, /costume_story_day|requested_view_match/);
  });
});
