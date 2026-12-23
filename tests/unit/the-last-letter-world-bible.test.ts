import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { requiredExpressions } from "../../src/look/brief.ts";
import { validateWorldBible } from "../../src/look/world-bible.ts";
import { buildImageChecklist } from "../../src/qc/checklist-v2.ts";
import { characterCardSummary } from "../../src/look/character-card.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const kavya = project.characters.find((c) => c.code === "CHAR_KAVYA")!;

test("The Last Letter fixture validates as World Bible", () => {
  assert.deepEqual(validateWorldBible(project), []);
});

test("character card records stable mark IDs and own-side marks", () => {
  const card = characterCardSummary(kavya);
  assert.match(card, /MARK_KAVYA_CHEEK_SCAR/);
  assert.match(card, /own-left cheek/);
});

test("expression bible defines five canonical expressions per character", () => {
  for (const character of project.characters) {
    const expressions = requiredExpressions(project, character);
    assert.equal(expressions.length, 5);
    assert.ok(expressions.some((e) => e.id === "neutral"));
  }
});

test("back reference view does not require facial mark checks for Kavya cheek scar", () => {
  const checklist = buildImageChecklist({
    deliverableType: "character_reference_sheet",
    project,
    entityCode: "CHAR_KAVYA",
    referenceView: "back",
    references: [{
      assetId: "ast_parent",
      sha256: "a".repeat(64),
      role: "character_identity",
      approved: true,
      lineage: "current",
      deliverableType: "character_design",
    }],
  });
  assert.equal(checklist.find((i) => i.item === "mark_side"), undefined);
});

test("character design checklist includes style bible and identity from fixture", () => {
  const checklist = buildImageChecklist({
    deliverableType: "character_design",
    project,
    entityCode: "CHAR_KAVYA",
    references: [],
  });
  assert.ok(checklist.some((i) => i.item === "character_traits_and_marks" && i.checkable));
  assert.ok(checklist.some((i) => i.item === "character_design_consistency" && i.checkable));
  assert.equal(checklist.find((i) => i.item === "costume_story_day"), undefined);
});

test("storyboard checklist resolves props by shot code", () => {
  const checklist = buildImageChecklist({
    deliverableType: "storyboard_frame",
    project,
    entityCode: "CHAR_KAVYA",
    shotCode: "SCENE_02_SH010",
    references: [],
  });
  const props = checklist.find((i) => i.item === "storyboard_props");
  assert.match(props?.expected ?? "", /PROP_001/);
});