import { test } from "node:test";
import assert from "node:assert/strict";
import { parseWorldHandoffJson } from "../../src/look/world-handoff-io.ts";
import { handoffToProjectFixture, isGroupCard, marksFromHandoff, parseFountainTitlePage, parseHeightCm } from "../../src/look/handoff-to-fixture.ts";
import { imagedCharacters, sceneMarksFor } from "../../src/look/cast.ts";
import { expandGroupExtra, storyboardBrief } from "../../src/prompts/storyboard-brief.ts";
import { validateShotList } from "../../src/look/shot-list.ts";
import { readFileSync } from "node:fs";

const sourced = (value: string) => ({ value, source: "script" });
function character(code: string, extra: Record<string, unknown> = {}) {
  return { code, name: code[0] + code.slice(1).toLowerCase(), appears: "on_screen", age: sourced("30 years old"), age_years: 30, description: sourced(`${code} a lean person with dark hair and a calm face`), features: { height: sourced("5'7\"") }, looks: [], marks: [], ...extra };
}
const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";
const U3 = "33333333-3333-4333-8333-333333333333";
function handoff() {
  return {
    handoff: {
      version: "world-handoff-v1", handoff_id: U1, project: "PRJ_TEST_FILM", bible_id: U2, breakdown_id: U3, bible_rev: 3,
      handed_off_at: "2026-12-23T08:16:00.000Z", by: "test", sha256: "a".repeat(64), to_confirm_at_g1: [],
      world: {
        project: "PRJ_TEST_FILM", version: "world-v1", breakdown_id: U3, continuity: [], eras: [],
        style: { look: { value: "Naturalistic", source: "script" }, aspect_ratio: { value: "16:9", source: "script" } },
        characters: [
          character("TARA", { marks: [
            { what: "small old burn scar", where: "forearm", own_side: "left", from_scene: null, until_scene: null },
            { what: "white bandage", where: "wrapped around own right wrist", own_side: "right", from_scene: "SC002", until_scene: null },
          ] }),
          character("CONTROL", { appears: "unseen", age_years: 45 }),
          character("PASSENGERS", { age_years: null, age: sourced("all ages, from children of about 5 to people in their 70s") }),
        ],
        locations: [{ code: "LOC_CABIN", name: "Cabin" }],
        props: [{ code: "PROP_LANTERN", name: "Lantern", scenes: ["SC001"], description: sourced("an old railway signal lantern with red glass") }],
      },
      scenes: [
        { scene_code: "SC001", location_code: "LOC_CABIN", time_of_day: "night", era: "PRESENT", cast: [{ code: "TARA", on_screen: true, look_code: null }], props: [] },
        { scene_code: "SC002", location_code: "LOC_CABIN", time_of_day: "day", era: "PRESENT", cast: [{ code: "TARA", on_screen: true, look_code: null }, { code: "PASSENGERS", on_screen: true, look_code: null }], props: [] },
      ],
    },
  };
}

test("a wrapped Module 1 hand-off parses and is not held to PRJ_1147's counts", () => {
  const parsed = parseWorldHandoffJson(handoff());
  assert.equal(parsed.ok, true, parsed.errors.join("; "));
});

test("hand-off with an unknown cast code is refused", () => {
  const bad = handoff();
  bad.handoff.scenes[0]!.cast.push({ code: "NOBODY", on_screen: true, look_code: null });
  assert.match(parseWorldHandoffJson(bad).errors.join(" "), /unknown cast member NOBODY/);
});

test("marks: permanent ones on identity images, scene-bound ones only from their scene", () => {
  const { marks, sceneMarks } = marksFromHandoff(handoff().handoff.world.characters[0] as never);
  assert.deepEqual(marks.map((m) => [m.description, m.ownSide]), [["small old burn scar", "left"]]);
  assert.deepEqual(sceneMarks.map((m) => [m.description, m.fromScene]), [["white bandage", "SC002"]]);
});

test("groups, unseen voices and heights", () => {
  const h = handoff().handoff.world.characters;
  assert.equal(isGroupCard(h[2] as never), true);
  assert.equal(isGroupCard(h[0] as never), false);
  assert.equal(parseHeightCm({ features: { height: sourced("4'1\"") } }), 124);
  assert.equal(parseHeightCm({ features: { height: sourced("about 1.52 m to 1.80 m") } }), 152);
  assert.equal(parseHeightCm({ features: {} }), undefined);
  const project = handoffToProjectFixture(parseWorldHandoffJson(handoff()).handoff!, "x");
  assert.deepEqual(imagedCharacters(project).map((c) => c.code), ["TARA"]);
  assert.equal(project.characters.find((c) => c.code === "CONTROL")?.appears, "unseen");
  assert.equal(project.characters.find((c) => c.code === "PASSENGERS")?.group, true);
  const tara = project.characters.find((c) => c.code === "TARA")!;
  assert.deepEqual(sceneMarksFor(project, tara, "SC001"), []);
  assert.equal(sceneMarksFor(project, tara, "SC002")[0]?.description, "white bandage");
});

test("project facts come from the script's title page, never from another project", () => {
  const meta = parseFountainTitlePage("Title: The Test\nGenre: Drama\nTone: Warm\nEra and Setting: Present day, a hill station\nContent Limits: no blood, no smoking\n/*\nSECRET WORDS\n*/\n\nINT. CABIN - NIGHT\n");
  assert.equal(meta.genre, "Drama");
  assert.deepEqual(meta.contentLimits, ["blood", "smoking"]);
  const project = handoffToProjectFixture(parseWorldHandoffJson(handoff()).handoff!, "x", meta);
  assert.equal(project.setting, "a hill station");
  assert.match(project.period ?? "", /^Present day/);
  assert.ok(project.filmStyle.forbid.includes("smoking"));
  const text = JSON.stringify(project);
  assert.doesNotMatch(text, /Mumbai|journalist|2011|PRJ_1147|SECRET WORDS/);
});

test("shots: crowds go in extras with their look; unseen voices stay out of frame", () => {
  const base = handoffToProjectFixture(parseWorldHandoffJson(handoff()).handoff!, "x");
  const shot = (codes: string[], extras?: string[]) => ({
    code: "SH002_01", sceneCode: "SC002", locationCode: "LOC_CABIN", shotSize: "medium wide", angle: "eye level", lens: "35mm", cameraMove: "static",
    composition: "Tara at the window.", screenPosition: "Tara screen-left.", eyeline: "out of the window", action: "she waves", durationSeconds: 3,
    characterCodes: codes, costumeCodes: codes.map(() => base.costumes[0]?.code ?? "TARA_LOOK"), propCodes: [], needsImage: false, ...(extras ? { extras } : {}),
  });
  const withCrowd = { ...base, shots: [shot(["TARA", "PASSENGERS"])] } as never;
  assert.ok(validateShotList(withCrowd).issues?.some?.((i: { rule: string }) => i.rule === "group_as_extras") ?? JSON.stringify(validateShotList(withCrowd)).includes("group_as_extras"));
  const withVoice = { ...base, shots: [shot(["TARA", "CONTROL"])] } as never;
  assert.match(JSON.stringify(validateShotList(withVoice)), /unseen_not_in_frame/);
  assert.match(expandGroupExtra(base, "SC002", "PASSENGERS: about 15 waving"), /^Passengers \(about 15 waving\), Ages: all ages/);
  assert.equal(expandGroupExtra(base, "SC002", "a motorcycle rider"), "a motorcycle rider");
});

test("PRJ_1147 fixture still builds from its own meta file (no change to its story facts)", () => {
  const project = JSON.parse(readFileSync("fixtures/PRJ_1147_CALL/project.json", "utf8"));
  assert.match(project.synopsis, /^A Mumbai journalist/);
  assert.equal(project.setting, "Mumbai and ancestral locations");
});
