import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { propStoryContext } from "../../src/prompts/story-context.ts";
import { buildSceneKeyPrompt } from "../../src/prompts/recipes.ts";
import { buildImageChecklist } from "../../src/qc/checklist-v2.ts";
import { classifyReportFailures, isLowConfidenceMustPass } from "../../src/qc/failure-classification.ts";

const project = JSON.parse(readFileSync("fixtures/PRJ_1147_CALL/project.json", "utf8"));
const prop = (code: string) => project.props.find((p: { code: string }) => p.code === code);
const scene = (code: string) => project.scenes.find((s: { code: string }) => s.code === code);

test("scene briefs carry the bible's lighting row, not placeholders", () => {
  const sc003 = scene("SC003");
  assert.match(sc003.lightDirection, /curtained window/);
  assert.match(sc003.practicalLights[0], /dusty shade/);
  assert.match(sc003.colourTemperature, /amber-grey/);
  assert.equal(sc003.weather, "rain outside");
  assert.doesNotMatch(JSON.stringify(project.scenes), /per location hand-off/);
});

test("an INT/EXT location takes the scene heading's setting (SC010 is INT. NIGHT)", () => {
  assert.equal(scene("SC010").setting, "interior");
  const location = project.locations.find((l: { code: string }) => l.code === "LOC_ANCESTRAL_HOUSE");
  const prompt = buildSceneKeyPrompt(project, location, scene("SC010"), "1K", [{ index: 1, assetId: "ast_location_ref", role: "location", purpose: "the approved location layout" }] as never);
  assert.match(prompt.text, /plays INSIDE/);
  const checklist = buildImageChecklist({ deliverableType: "scene_key", project, entityCode: "SC010", references: [] } as never);
  assert.match(checklist.find((c) => c.item === "scene_key_composition")!.expected, /must not show the outside/);
});

test("a present-day photo of 'older Rohan' asks for Rohan at 33, not 18 or 55", () => {
  const ctx = propStoryContext(project, prop("PROP_PHOTOGRAPH_OF_ROHAN_AND"));
  assert.match(ctx.expected, /Rohan: about 33 years old now/);
  const shown = /People shown:[^.]*\./.exec(ctx.expected)?.[0] ?? "";
  assert.doesNotMatch(shown, /Ananya/, "Ananya only looks at the photo; she is not in it");
  assert.match(ctx.expected, /disappeared on 14 August 2011/, "documents and photos see the cast facts");
});

test("a sibling photo dates both people to the same year, keeping the one-year gap", () => {
  const ctx = propStoryContext(project, prop("PROP_PHOTOGRAPH_OF_THE_TWO"));
  assert.match(ctx.expected, /Ananya: about 19 years old in 2011; Rohan: about 18 years old in 2011/);
});

test("documents and flashback props carry country and period; QC checks them", () => {
  assert.match(propStoryContext(project, prop("PROP_WITNESS_STATEMENT")).expected, /India.*not American or British/);
  assert.match(propStoryContext(project, prop("PROP_PASSING_TRUCK")).expected, /Period: 2011/);
  const checklist = buildImageChecklist({ deliverableType: "prop_reference", project, entityCode: "PROP_WITNESS_STATEMENT", references: [] } as never);
  const item = checklist.find((c) => c.item === "prop_story_consistency");
  assert.ok(item?.mustPass && item.checkable);
});

test("a dry look's garments flow to its soaked twin (ANANYA_YOUNG OUTFIT_01 = LOOK_01 wet)", () => {
  const outfit = project.costumes.find((c: { code: string }) => c.code === "ANANYA_YOUNG_OUTFIT_01");
  assert.match(outfit.garments[0], /kurta top and jeans/);
  assert.match(outfit.garments[0], /soaked/);
});

test("a low-confidence must-pass is repaired with its doubt named, not a generic note", () => {
  const row = { item: "scene_key_time_lighting", answer: "pass" as const, mustPass: true, confidence: 0.55, evidence: "window reads as daytime" };
  assert.ok(isLowConfidenceMustPass(row));
  const checklist = [{ item: "scene_key_time_lighting", description: "", expected: "evening", source: "scene", mustPass: true, checkable: true, kind: "lighting" as const, referenceAssetIds: [] }];
  const failures = classifyReportFailures({ assetId: "a", verdict: "fail", answers: [row], reviewer: "qc-reviewer", sawGenerationPrompt: false, createdAt: "" } as never, checklist);
  assert.equal(failures.length, 1);
  assert.match(failures[0]!.evidence, /Borderline.*daytime/);
});
