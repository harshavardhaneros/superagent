import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildCharacterFacePrompt, buildExpressionSetPrompt, buildReferenceSheetPrompt, CANONICAL_PORTRAIT_COMPOSITION, designOptionsFor, screenSideWhenFacingCamera } from "../../src/prompts/recipes.ts";
import { characterBrief, requiredExpressions } from "../../src/look/brief.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/first-light-demo/project.json", "utf8")));
const mira = project.characters[0]!;

test("fixture validates and stays fictional", () => {
  assert.equal(project.fictional, true);
  assert.equal(project.projectId, "FIRST_LIGHT_DEMO");
});

test("face prompt states own-side and screen-side", () => {
  const prompt = buildCharacterFacePrompt(project, mira, "1K");
  assert.match(prompt.text, /own left cheek/);
  assert.match(prompt.text, /faces the camera\. Natural, realistic/);
  assert.match(prompt.text, /screen-right/);
  assert.equal(prompt.references.length, 0);
  assert.equal(prompt.aspectRatio, "3:4");
  assert.equal(screenSideWhenFacingCamera("right"), "screen-left when the character faces the camera");
});

test("design options share one composition and do not change the camera crop", () => {
  const brief = characterBrief(project, mira);
  assert.deepEqual(brief.storyDependentChanges, []);
  assert.match(brief.fixedIdentity.join(" "), /27 years old/);
  assert.equal(brief.costumes[0]?.code, "MIRA_DAY_01");
  const concepts = designOptionsFor(mira).map((option, index) => buildCharacterFacePrompt(project, mira, "1K", index + 1));
  assert.equal(new Set(concepts.map((item) => item.text)).size, 3);
  assert.equal(new Set(concepts.map((item) => item.aspectRatio)).size, 1);
  for (const prompt of concepts) {
    assert.equal(prompt.text.includes(CANONICAL_PORTRAIT_COMPOSITION), true);
    assert.doesNotMatch(prompt.text, /closer crop|three-quarter view/);
    assert.match(prompt.text, /27-year-old Indian woman/);
    assert.match(prompt.text, /medium brown skin/);
    assert.match(prompt.text, /oval face/);
    assert.match(prompt.text, /dark brown eyes/);
    assert.match(prompt.text, /shoulder-length naturally wavy black hair/);
    assert.equal(prompt.text.includes("Keep this hairstyle unchanged: " + mira.hair), true);
    assert.doesNotMatch(prompt.text, /low braid/);
    assert.match(prompt.text, /slim/);
    assert.match(prompt.text, /own left cheek/);
    assert.match(prompt.text, /no stylised makeup/);
    assert.match(prompt.text, /Do not use a story costume/);
  }
  const expressions = requiredExpressions(project, mira).map((item) => item.id);
  assert.deepEqual(expressions, ["neutral", "noticing", "looking_down"]);
  assert.throws(() => buildExpressionSetPrompt(project, mira, "1K", [], ["neutral", "noticing"]), /separate image/);
});

test("reference views are separate images of one identity", () => {
  const views = ["front", "three_quarter", "back", "profile"] as const;
  const prompts = views.map((view) => buildReferenceSheetPrompt(project, mira, "1K", [
    { index: 1, assetId: "ast_test", role: "character_identity", purpose: "the approved identity of Mira. Match this face exactly." },
  ], [view]));
  assert.match(prompts[0]!.text, /Image 1 is the approved identity of Mira/);
  assert.match(prompts[0]!.text, /Front view/);
  assert.match(prompts[1]!.text, /Three-quarter view/);
  assert.match(prompts[2]!.text, /Back view/);
  assert.match(prompts[3]!.text, /Profile view/);
  for (const prompt of prompts) {
    assert.equal(prompt.aspectRatio, "3:4");
    assert.doesNotMatch(prompt.text, /slight smile/);
    assert.match(prompt.text, /not a collage/);
    assert.match(prompt.text, new RegExp(mira.hair.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
});

test("another character keeps her own hairstyle in every design option and view", () => {
  const meeraProject = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/meera-gating/project.json", "utf8")));
  const meera = meeraProject.characters[0]!;
  for (const prompt of designOptionsFor(meera).map((_, index) => buildCharacterFacePrompt(meeraProject, meera, "1K", index + 1))) {
    assert.match(prompt.text, /low braid/);
    assert.equal(prompt.text.includes(meera.hair), true);
    assert.doesNotMatch(prompt.text, /shoulder-length/);
    assert.match(prompt.text, /own left cheek/);
  }
  const sheet = buildReferenceSheetPrompt(meeraProject, meera, "1K", [
    { index: 1, assetId: "ast_test", role: "character_identity", purpose: "the approved identity of Meera." },
  ], ["back"]);
  assert.match(sheet.text, /low braid/);
  assert.doesNotMatch(sheet.text, /shoulder-length|hair length and wave/);
});

test("a man's design names follow his hair and do not use her", () => {
  const aaravProject = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/aarav-demo/project.json", "utf8")));
  const aarav = aaravProject.characters[0]!;
  const options = designOptionsFor(aarav);
  assert.deepEqual(options.map((option) => option.label), ["Part off his own right", "Fuller natural brows", "Centred part"]);
  const prompts = options.map((_, index) => buildCharacterFacePrompt(aaravProject, aarav, "1K", index + 1));
  for (const prompt of prompts) {
    assert.match(prompt.text, /own-right eyebrow/);
    assert.match(prompt.text, /short textured black hair/);
    assert.doesNotMatch(prompt.text, /\bher own\b|Hair tucked|Fuller hair ends|shoulder-length/);
  }
  const sheet = buildReferenceSheetPrompt(aaravProject, aarav, "1K", [
    { index: 1, assetId: "ast_test", role: "character_identity", purpose: "the approved identity of Aarav." },
  ], ["front", "three_quarter"]);
  assert.match(sheet.text, /He faces the camera/);
  assert.match(sheet.text, /eyebrow/);
  assert.doesNotMatch(sheet.text, /her own|cheek mark/);
});
