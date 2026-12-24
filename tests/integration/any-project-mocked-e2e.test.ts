/**
 * Any project, end to end (mocked images and QC): a made-up film that shares nothing with PRJ_1147 or
 * The Last Signal goes from a world hand-off through every image stage to storyboard frames.
 * Guards against code that only works for one example.
 */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { parseWorldHandoffJson } from "../../src/look/world-handoff-io.ts";
import { handoffToProjectFixture, parseFountainTitlePage } from "../../src/look/handoff-to-fixture.ts";
import { imagedCharacters, imagedCostumes } from "../../src/look/cast.ts";
import { validateShotList } from "../../src/look/shot-list.ts";
import { validateWorldBible } from "../../src/look/world-bible.ts";
import { designCandidateCount } from "../../src/look/design-selection.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { runCharacterDesign, runCostumeReference, runExpressions, runReferenceSheet } from "../../src/workflows/run.ts";
import { runLocationDesigns, runPropReferences, runSceneKeys, runStoryboardFrames } from "../../src/workflows/deliverables.ts";
import { referenceViewsForProject, selectedDesign } from "../../src/workflows/gates.ts";
import { currentDeliverableSlots } from "../../src/handoff/current-deliverables.ts";
import { buildStoryboardPrompt, buildCharacterFacePrompt, buildPropPrompt } from "../../src/prompts/recipes.ts";
import { tllWorkflowDeps } from "../helpers/tll-mocked-e2e-helpers.ts";

const src = (value: string) => ({ value, source: "script" });
const U = (n: number) => `${n}${n}${n}${n}${n}${n}${n}${n}-${n}${n}${n}${n}-4${n}${n}${n}-8${n}${n}${n}-${String(n).repeat(12)}`;
const look = (code: string, costume: string, scenes: string[]) => ({ look_code: code, era: "PRESENT", costume_code: code, story_days: [1], scenes, costume: src(costume), hair_makeup: src("natural, no make-up") });
const person = (code: string, name: string, age: number, voice: string, extra: Record<string, unknown> = {}) => ({
  code, name, appears: "on_screen", variant_of: null, inherits: [], age: src(`${age} years old`), age_years: age,
  description: { ...src(`lean build; ${name} has red hair`), note: "" },
  features: { face: src("long face, freckles, grey-green eyes"), skin: src("fair, freckled"), hair: src("short red hair"), eyes: src("grey-green eyes"), build: src("lean"), height: src("178 cm") },
  marks: [], voice: { age_sound: src(voice) }, looks: [], ...extra,
});

function handoff() {
  return {
    handoff: {
      version: "world-handoff-v1", handoff_id: U(1), project: "PRJ_NORTH_LIGHT", bible_id: U(2), breakdown_id: U(3), bible_rev: 2,
      handed_off_at: "2026-12-23T08:00:00.000Z", by: "test", sha256: "b".repeat(64), to_confirm_at_g1: [],
      world: {
        project: "PRJ_NORTH_LIGHT", version: "world-v1", breakdown_id: U(3), continuity: [], eras: [],
        style: { look: src("Muted naturalistic"), aspect_ratio: src("16:9") },
        characters: [
          person("ELIN", "Elin", 40, "sounds like a woman in her forties", {
            description: { ...src("lean, weathered; red hair in a knot; ferry captain"), note: "Also: “accessories: brass compass on a chain around her neck”" },
            marks: [{ what: "cut above the eyebrow", where: "own right eyebrow", own_side: "right", from_scene: "SC002", until_scene: null }],
            looks: [look("ELIN_COAT", "navy wool pea coat, grey jumper, black boots", ["SC001", "SC002"])],
          }),
          person("ELIN_CHILD", "Young Elin", 9, "a child", { variant_of: "ELIN", looks: [look("ELIN_CHILD_DRESS", "green raincoat, yellow boots", ["SC003"])] }),
          { ...person("HARBOUR", "Harbour radio", 50, "flat, male"), appears: "unseen" },
          { ...person("FISHERS", "Fishers", 30, ""), age_years: null, age: src("adults, a mix from 25 to 60"), looks: [look("FISHERS_GEAR", "orange oilskins, rubber boots", ["SC002"])] },
        ],
        locations: [
          { code: "LOC_WHEELHOUSE", name: "Wheelhouse", int_ext: "INT", description: src("small ferry wheelhouse with a wooden wheel"), floor_plan: { features: [] }, lighting: [] },
          { code: "LOC_QUAY", name: "Quay", int_ext: "EXT", description: src("stone quay in a fjord village"), floor_plan: { features: [] }, lighting: [] },
        ],
        props: [
          { code: "PROP_TIDE_TABLE", name: "Tide Table", scenes: ["SC001"], description: src("a printed tide table pinned by the wheel") },
          { code: "PROP_FERRY", name: "Ferry", scenes: ["SC002"], description: src("small white car ferry with a red stripe") },
        ],
      },
      scenes: [
        { scene_code: "SC001", location_code: "LOC_WHEELHOUSE", time_of_day: "night", era: "PRESENT", cast: [{ code: "ELIN", on_screen: true, look_code: "ELIN_COAT" }, { code: "HARBOUR", on_screen: false, look_code: null }], props: ["PROP_TIDE_TABLE"] },
        { scene_code: "SC002", location_code: "LOC_QUAY", time_of_day: "dawn", era: "PRESENT", cast: [{ code: "ELIN", on_screen: true, look_code: "ELIN_COAT" }, { code: "FISHERS", on_screen: true, look_code: "FISHERS_GEAR" }], props: ["PROP_FERRY"] },
        { scene_code: "SC003", location_code: "LOC_QUAY", time_of_day: "day", era: "PRESENT", cast: [{ code: "ELIN_CHILD", on_screen: true, look_code: "ELIN_CHILD_DRESS" }], props: [] },
      ],
    },
  };
}

const shot = (code: string, sceneCode: string, locationCode: string, chars: string[], looks: string[], props: string[], extra: Record<string, unknown> = {}) => ({
  code, sceneCode, locationCode, needsImage: true, storyboardReason: "hero_shot", shotSize: "medium wide", cameraAngle: "eye level", lens: "35mm",
  composition: "The person stands at screen-left in the place.", eyeline: "screen-right", screenPosition: chars.length ? `${chars.map((c) => c === "ELIN" ? "Elin" : "Young Elin").join(", ")} screen-left` : "centre",
  action: "a still moment in the scene", characterCodes: chars, costumeCodes: looks, propCodes: props, durationSeconds: 3, ...extra,
});

test("a new project, taken as it is, runs every stage to storyboard frames", async () => {
  const parsed = parseWorldHandoffJson(handoff());
  assert.equal(parsed.ok, true, parsed.errors.join("; "));
  const meta = parseFountainTitlePage("Title: North Light\nGenre: Drama\nEra and Setting: Present day, 2026, a fjord village in Norway\nContent Limits: no smoking\n\nINT. WHEELHOUSE - NIGHT\n");
  const base = handoffToProjectFixture(parsed.handoff!, "x", meta, { SC001: "INT", SC002: "EXT", SC003: "EXT" }, { SC002: "EXT. QUAY - DAWN - INTERCUT WITH WHEELHOUSE" });
  base.props = base.props.map((p) => p.code === "PROP_FERRY"
    ? { ...p, staging: "set_piece" as const, home: "LOC_QUAY: moored at the end of the quay" }
    : { ...p, staging: "set_dressing" as const, home: "LOC_WHEELHOUSE: pinned to the panel beside the wheel" });
  const project = projectFixtureSchema.parse({
    ...base,
    expressions: [{ id: "neutral", characterCode: "ELIN", label: "neutral, at rest", sceneEvidence: ["Identity anchor for SC001-SC002"], facialMuscles: "Relaxed face, no active expression", eyes: "Open, calm, looking at camera", eyebrows: "Level, relaxed", mouth: "Closed, relaxed lips", intensity: "low", framing: "Head-and-shoulders close-up portrait, plain background", unchanged: ["face shape, features and skin tone"], mustNotChange: ["identity"] }],
    shots: [
      shot("SH001_01", "SC001", "LOC_WHEELHOUSE", ["ELIN"], ["ELIN_COAT"], ["PROP_TIDE_TABLE"], { propPlacements: ["PROP_TIDE_TABLE: pinned to the panel beside the wheel"] }),
      shot("SH002_01", "SC002", "LOC_QUAY", ["ELIN"], ["ELIN_COAT"], ["PROP_FERRY"], { extras: ["FISHERS: four, mending nets in the background"] }),
      shot("SH002_02", "SC002", "LOC_WHEELHOUSE", ["ELIN"], ["ELIN_COAT"], []),
      shot("SH003_01", "SC003", "LOC_QUAY", ["ELIN_CHILD"], ["ELIN_CHILD_DRESS"], []),
    ],
  });

  // Taken as it is: no fact from another project, and the new facts are understood.
  assert.doesNotMatch(JSON.stringify(project), /Mumbai|India|Ananya|Tara|2011|PRJ_1147|SIGNAL/);
  assert.deepEqual(validateWorldBible(project), []);
  const report = validateShotList(project);
  assert.equal(report.ok, true, JSON.stringify(report));
  assert.deepEqual(imagedCharacters(project).map((c) => c.code), ["ELIN", "ELIN_CHILD"]);
  const elin = project.characters.find((c) => c.code === "ELIN")!;
  assert.equal(elin.gender, "woman");
  assert.equal(project.characters.find((c) => c.code === "ELIN_CHILD")!.gender, "girl");
  assert.deepEqual(elin.marks, []);
  assert.equal(elin.sceneMarks?.[0]?.fromScene, "SC002");
  assert.match(buildCharacterFacePrompt(project, elin, "1K").text, /40-year-old woman/);
  assert.doesNotMatch(buildCharacterFacePrompt(project, elin, "1K").text, /cut above the eyebrow/, "a scene injury is not on the design");
  const quay = buildStoryboardPrompt(project, project.shots[1]!, "1K", []).text;
  assert.match(quay, /cut above the eyebrow/);
  assert.match(quay, /Fishers \(four, mending nets in the background\)/);
  assert.match(quay, /Norway/);
  assert.doesNotMatch(quay, /Indian/);
  // The ferry is a set piece: at its home on the quay in the frame, and pictured full size, not on a tabletop.
  assert.match(quay, /Where the Ferry is in this instant: moored at the end of the quay/);
  assert.match(quay, /The place is exactly Quay as in the attached scene key/);
  const ferry = buildPropPrompt(project, project.props.find((p) => p.code === "PROP_FERRY")!, "1K").text;
  assert.match(ferry, /full-size Ferry/);
  assert.match(ferry, /Not a model, miniature, toy or diorama/);
  assert.doesNotMatch(ferry, /plain light grey surface/);

  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "any-project-")));
  const base2 = tllWorkflowDeps(store);
  const deps = { ...base2, semanticReviewer: async (request: never) => {
    const r = await (base2.semanticReviewer as (x: never) => Promise<{ answers: Array<{ evidence: string }> }>)(request);
    return { ...r, answers: r.answers.map((a) => ({ ...a, evidence: `${a.evidence} Screen-left is the person's own right; screen-right is their own left.` })) };
  } } as typeof base2;
  for (const c of imagedCharacters(project)) {
    await runCharacterDesign({ project, characterCode: c.code, candidateCount: designCandidateCount(project, c), framing: "face", maxAttempts: 1 }, deps);
    const design = selectedDesign(store, project.projectId, c.code, project)!;
    await runReferenceSheet({ project, characterCode: c.code, identityAssetId: design.assetId, views: [...referenceViewsForProject(project)], maxAttempts: 1 }, deps);
    await runExpressions({ project, characterCode: c.code, maxAttempts: 1 }, deps);
  }
  for (const look of imagedCostumes(project)) {
    const r = await runCostumeReference({ project, characterCode: look.characterCode, costumeCode: look.code }, deps);
    if (process.env.DEBUG_ANY) console.log("COSTUME", look.code, r.status, r.message);
  }
  for (const p of project.props) await runPropReferences({ project, propCode: p.code }, deps);
  for (const l of project.locations) await runLocationDesigns({ project, locationCode: l.code }, deps);
  for (const s of project.scenes) await runSceneKeys({ project, sceneCode: s.code }, deps);
  for (const s of project.shots) await runStoryboardFrames({ project, shotCode: s.code }, deps);

  const slots = currentDeliverableSlots(project, store.listAssets(project.projectId), store.projectDir(project.projectId));
  const missing = slots.filter((slot) => !slot.accepted).map((slot) => slot.slot);
  assert.deepEqual(missing, [], `every slot accepted; missing: ${missing.join(", ")}`);
  assert.equal(slots.filter((s) => s.kind === "storyboard_frame").length, 4);
  // The intercut shot is lit by the wheelhouse scene key, not the quay's.
  const intercut = store.listAssets(project.projectId).find((a) => a.deliverableType === "storyboard_frame" && a.entityCode === "SH002_02")!;
  const keys = intercut.referenceAssetIds.map((id) => store.getAsset(project.projectId, id)).filter((a) => a.deliverableType === "scene_key").map((a) => a.entityCode);
  assert.deepEqual(keys, ["SC001"]);
  // The set is drawn with its own set dressing: the wheelhouse design and its scene key carry the tide table picture.
  const assets = store.listAssets(project.projectId);
  const tide = assets.find((a) => a.deliverableType === "prop_reference" && a.entityCode === "PROP_TIDE_TABLE")!;
  const wheelhouse = assets.find((a) => a.deliverableType === "location_design" && a.entityCode === "LOC_WHEELHOUSE")!;
  assert.ok(wheelhouse.referenceAssetIds.includes(tide.assetId), "the location design is drawn from the set-dressing prop picture");
  const sc001 = assets.find((a) => a.deliverableType === "scene_key" && a.entityCode === "SC001")!;
  assert.ok(sc001.referenceAssetIds.includes(tide.assetId), "the scene key keeps the set-dressing prop picture");
  const quayDesign = assets.find((a) => a.deliverableType === "location_design" && a.entityCode === "LOC_QUAY")!;
  assert.ok(!quayDesign.referenceAssetIds.includes(tide.assetId), "set dressing stays in its own location");
});

test("prompt notes (agent data, not code) reach only their own picture's prompt", () => {
  const parsed = parseWorldHandoffJson(handoff());
  const base = handoffToProjectFixture(parsed.handoff!, "x", {}, { SC001: "INT", SC002: "EXT", SC003: "EXT" });
  const project = projectFixtureSchema.parse({
    ...base,
    shots: [shot("SH001_01", "SC001", "LOC_WHEELHOUSE", ["ELIN"], ["ELIN_COAT"], []), shot("SH003_01", "SC003", "LOC_QUAY", ["ELIN_CHILD"], ["ELIN_CHILD_DRESS"], [])],
    promptNotes: [
      { target: "SH001_01", note: "Her face fills the right third of the frame.", reason: "storyboard_shot_size failed 3 times" },
      { target: "ELIN:design", note: "Freckles across the nose are clearly visible.", reason: "identity failed: no freckles" },
    ],
  });
  const elin = project.characters.find((c) => c.code === "ELIN")!;
  assert.match(buildStoryboardPrompt(project, project.shots[0]!, "1K", []).text, /Director's notes.*right third/);
  assert.doesNotMatch(buildStoryboardPrompt(project, project.shots[1]!, "1K", []).text, /Director's notes/);
  assert.match(buildCharacterFacePrompt(project, elin, "1K").text, /Freckles across the nose/);
});
