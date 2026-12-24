/**
 * Set continuity, prop placement, set pieces and the per-card attempt budget (2026-12-23 review of The Last Signal:
 * the cabin walls changed colour in the first frame, the lantern hung outside in the last one, the fallen tree came
 * back as a diorama, and some frames took 9 attempts over several runs).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validateShotList, looksLikeSetPiece } from "../../src/look/shot-list.ts";
import { propPlacementFor, storyboardBrief } from "../../src/prompts/storyboard-brief.ts";
import { buildPropPrompt, buildStoryboardPrompt } from "../../src/prompts/recipes.ts";
import { buildImageChecklist } from "../../src/qc/checklist-v2.ts";
import { overruleAdvisoryTextFlags } from "../../src/qc/enforce.ts";
import { bestEarlierAttempt, versionAttemptsForSlot, cardShaFor, generateDeliverableWithRepair, pendingRevision, requestRevision, lifetimeAttemptCap, priorAttemptsForSlot, recordAttempt } from "../../src/workflows/run.ts";
import { planContext } from "../../scripts/production/plan-context.ts";

// The Last Signal stays out of git (story documents); without it these tests are skipped, not failed.
const HAVE_TLS = existsSync("fixtures/PRJ_THE_LAST_SIGNAL/project.json") && existsSync("inputs/PRJ_THE_LAST_SIGNAL/01_breakdown/scenes/SC001.json");
const opts = { skip: HAVE_TLS ? false : "PRJ_THE_LAST_SIGNAL fixture not present" };
const tls = () => JSON.parse(readFileSync("fixtures/PRJ_THE_LAST_SIGNAL/project.json", "utf8"));
const shotOf = (project: any, code: string) => project.shots.find((s: { code: string }) => s.code === code);

test("a prop is placed by its card; set dressing otherwise stays at its home, only in its own location", opts, () => {
  const project = tls();
  const lantern = project.props.find((p: { code: string }) => p.code === "PROP_SIGNAL_LANTERN");
  const inCabin = { ...shotOf(project, "SH001_01"), propPlacements: [] };
  assert.match(propPlacementFor(inCabin, lantern)!, /hook on the inside wall/);
  const onTrack = { ...shotOf(project, "SH005_01"), propPlacements: [] };
  assert.equal(propPlacementFor(onTrack, lantern), undefined, "a cabin home never applies on the track");
  assert.match(propPlacementFor(shotOf(project, "SH005_01"), lantern)!, /own left hand/);
  const phone = project.props.find((p: { code: string }) => p.code === "PROP_ISHAAN_PHONE");
  assert.equal(propPlacementFor({ ...inCabin, propPlacements: [] }, phone), undefined, "a hand prop has no home");
});

test("a wide frame is told the set is the scene key, with the floor plan; a close frame keeps only its materials", opts, () => {
  const project = tls();
  const wide = storyboardBrief(project, shotOf(project, "SH001_01"));
  assert.match(wide.setLine, /The place is exactly Signal Cabin as in the attached scene key/);
  assert.match(wide.setLine, /Desk: on the left when facing the levers/);
  assert.match(wide.setLine, /Camera direction in this set: towards the track-side windows/);
  assert.doesNotMatch(wide.setLine, /does not say/, "features the script leaves unplaced are not rules");
  const close = storyboardBrief(project, shotOf(project, "SH007_05"));
  assert.match(close.setLine, /same materials and colours as in the scene key/);
  const prompt = buildStoryboardPrompt(project, shotOf(project, "SH007_05"), "1K" as never, []).text;
  assert.match(prompt, /Where the Signal Lantern is in this instant: hanging on its iron hook on the inside wall/);
  assert.match(buildStoryboardPrompt(project, shotOf(project, "SH001_01"), "1K" as never, []).text, /Where Ishaan's Phone is in this instant/);
});

test("storyboard QC checks the set against the scene key and each prop's place", opts, () => {
  const project = tls();
  const rows = buildImageChecklist({ deliverableType: "storyboard_frame", project, entityCode: "SH007_05", shotCode: "SH007_05", references: [] });
  const set = rows.find((r) => r.item === "storyboard_set_continuity")!;
  assert.ok(set && set.mustPass);
  const props = rows.find((r) => r.item === "storyboard_props")!;
  assert.match(props.expected, /where it must be: hanging on its iron hook on the inside wall/);
  assert.match(props.expected, /outside instead of inside, fails/);
});

test("shot-list QC: every drawn prop is placed, placements name the shot's props, every scene is covered", opts, () => {
  const project = tls();
  assert.deepEqual(validateShotList(project).errors, []);
  const bad = JSON.parse(JSON.stringify(project));
  const s = shotOf(bad, "SH005_06");
  s.propPlacements = ["PROP_TORCH: in Ishaan's hand somewhere"];
  bad.shots = bad.shots.filter((x: { sceneCode: string }) => x.sceneCode !== "SC006");
  const rules = new Set(validateShotList(bad).errors.map((e) => `${e.shot}:${e.rule}`));
  assert.ok(rules.has("SH005_06:placement_names_shot_prop"));
  assert.ok(rules.has("SH005_06:prop_placed"));
  assert.ok(rules.has("SC006:every_scene_has_a_shot"));
  assert.equal(looksLikeSetPiece({ name: "Passenger Train", description: "blue passenger train" }), true);
  assert.equal(looksLikeSetPiece({ name: "Signal Lantern", description: "old brass hand lantern" }), false);
});

test("a set piece is photographed full size in its place, and QC fails anything added to a prop picture", opts, () => {
  const project = tls();
  const tree = project.props.find((p: { code: string }) => p.code === "PROP_FALLEN_PINE_TREE");
  const text = buildPropPrompt(project, tree, "1K" as never).text;
  assert.match(text, /full-size Fallen Pine Tree/);
  assert.match(text, /in Railway Track/);
  assert.match(text, /Not a model, miniature, toy or diorama/);
  assert.doesNotMatch(text, /plain light grey surface/);
  const rows = buildImageChecklist({ deliverableType: "prop_reference", project, entityCode: "PROP_FALLEN_PINE_TREE", references: [] });
  const only = rows.find((r) => r.item === "prop_only_the_object")!;
  assert.ok(only.mustPass);
  assert.match(only.description, /not a model, miniature, toy or diorama/);
  assert.equal(rows.find((r) => r.item === "no_watermark")!.mustPass, false, "a corner flag alone never fails a prop");
  const answers = overruleAdvisoryTextFlags([
    { item: "no_watermark", answer: "fail", mustPass: false, evidence: "A high-contrast mark was measured in a corner." },
    { item: "prop_only_the_object", answer: "pass", mustPass: true, evidence: "Only the tree on the track." },
  ]);
  assert.equal(answers[0]!.answer, "not_applicable");
});

test("the attempt budget is 4 per picture across every version; a prompt note or new card never resets it; the cap stops generation", opts, async () => {
  const project = tls();
  const dir = mkdtempSync(join(tmpdir(), "budget-"));
  const deps = { store: { projectDir: () => dir, listAssets: () => [] } } as never;
  const slot = { deliverableType: "storyboard_frame", entityCode: "SH001_01", view: "SH001_01" };
  assert.equal(lifetimeAttemptCap(), 4);
  for (let i = 0; i < 4; i += 1) recordAttempt(deps, project, slot);
  assert.equal(priorAttemptsForSlot(deps, project, slot), 4);
  const noted = { ...project, promptNotes: [{ target: "SH001_01", note: "a longer note for this frame", reason: "failed twice on eyeline" }] };
  assert.equal(cardShaFor(noted, slot), cardShaFor(project, slot), "a prompt note is not part of the card");
  assert.equal(priorAttemptsForSlot(deps, noted, slot), 4);
  const result = await generateDeliverableWithRepair(deps, { project, prompt: {} as never, sent: [], inputs: {}, persist: { ...slot, project, projectId: project.projectId } as never, call: {} as never });
  assert.equal(result.capReached, true);
  assert.equal(result.assets.length, 0);
  const replanned = JSON.parse(JSON.stringify(project));
  shotOf(replanned, "SH001_01").composition += " Tara now faces the door.";
  assert.equal(priorAttemptsForSlot(deps, replanned, slot), 4, "a rewritten card does not buy new attempts: 4 per picture, for good");
  assert.equal(versionAttemptsForSlot(deps, replanned, slot), 0, "but the best-attempt search starts from the new card's pictures");
  recordAttempt(deps, replanned, slot);
  assert.equal(priorAttemptsForSlot(deps, replanned, slot), 5);
});

test("the planning brief carries the writer's notes, who holds what, screen texts and the floor plan", opts, () => {
  const handoff = JSON.parse(readFileSync("inputs/PRJ_THE_LAST_SIGNAL/02_world_bible/world_handoff.json", "utf8"));
  const scene = JSON.parse(readFileSync("inputs/PRJ_THE_LAST_SIGNAL/01_breakdown/scenes/SC001.json", "utf8"));
  const text = planContext({ handoff, scenes: [scene] });
  assert.match(text, /BLOCKING: Tara stands at the levers SCREEN-LEFT/);
  assert.match(text, /PROP_ISHAAN_PHONE .*held by ISHAAN/);
  assert.match(text, /SCREEN TEXT .*"CLOSE SIGNAL 9 TONIGHT"/);
  assert.match(text, /Hook for the signal lantern: beside the platform door/);
});

test("a later run continues from the card's best attempt, but only when its faults are local", opts, () => {
  const project = tls();
  const dir = mkdtempSync(join(tmpdir(), "best-"));
  const slot = { deliverableType: "storyboard_frame", entityCode: "SH001_06", view: "SH001_06" };
  const make = (id: string, at: string, failed: string[]) => {
    mkdirSync(join(dir, "assets", id), { recursive: true });
    writeFileSync(join(dir, "assets", id, "qc.json"), JSON.stringify({ assetId: id, verdict: "fail", answers: failed.map((item) => ({ item, answer: "fail", mustPass: true, confidence: 0.9, evidence: "x" })) }));
    return { assetId: id, deliverableType: "storyboard_frame", entityCode: "SH001_06", view: "SH001_06", revision: 1, createdAt: at, lineage: "current" };
  };
  let assets = [make("a1", "2026-12-23T10:00:00Z", ["storyboard_props"]), make("a2", "2026-12-23T10:01:00Z", ["costume_TARA", "storyboard_scene_light"]), make("a3", "2026-12-23T10:02:00Z", ["storyboard_composition", "storyboard_props"])];
  const deps = { store: { projectDir: () => dir, listAssets: () => assets } } as never;
  recordAttempt(deps, project, slot);
  const budget = JSON.parse(readFileSync(join(dir, "attempt-budget.json"), "utf8"));
  budget["storyboard_frame:SH001_06:SH001_06"].since = "2026-12-23T09:00:00Z";
  writeFileSync(join(dir, "attempt-budget.json"), JSON.stringify(budget));
  assert.equal(bestEarlierAttempt(deps, project, slot)?.asset.assetId, "a1", "fewest failures, all local: edit it");
  assets = [make("c1", "2026-12-23T10:00:00Z", ["storyboard_props"]), make("c2", "2026-12-23T10:05:00Z", ["storyboard_composition"])];
  assert.equal(bestEarlierAttempt(deps, project, slot)?.asset.assetId, "c1", "a newer whole-frame failure never hides an editable picture");
  assets = [make("b1", "2026-12-23T10:03:00Z", ["storyboard_scene_light"])];
  assert.equal(bestEarlierAttempt(deps, project, slot), undefined, "a light failure is whole-frame: never re-attached");
});

test("an insert gets no set line; costume QC judges only what the framing shows", opts, () => {
  const project = tls();
  assert.equal(storyboardBrief(project, shotOf(project, "SH001_02")).setLine, "");
  const rows = buildImageChecklist({ deliverableType: "storyboard_frame", project, entityCode: "SH002_01", shotCode: "SH002_01", references: [] });
  assert.match(rows.find((r) => r.item === "costume_TARA_YOUNG")!.description, /outside the frame, hidden by the pose or an object, or too small .* is a PASS/);
});

test("the set is drawn with its own props: location design, scene key and their QC", opts, async () => {
  const project = tls();
  const { setDressingFor } = await import("../../src/prompts/storyboard-brief.ts");
  const { buildLocationPrompt, buildSceneKeyPrompt } = await import("../../src/prompts/recipes.ts");
  const cabin = project.locations.find((l) => l.code === "LOC_SIGNAL_CABIN")!;
  assert.deepEqual(setDressingFor(project, cabin.code).map((d) => d.prop.code).sort(), ["PROP_CLOSURE_NOTICE", "PROP_PHOTO_OF_BABUJI", "PROP_SIGNAL_LANTERN"]);
  assert.deepEqual(setDressingFor(project, "LOC_RAILWAY_TRACK"), [], "a set piece (the fallen tree) is an event, not set dressing");
  const refs = [{ index: 1, assetId: "ast_lantern", role: "prop" as const, purpose: "the accepted prop Signal Lantern (PROP_SIGNAL_LANTERN): exactly how this object looks." }];
  const design = buildLocationPrompt(project, cabin, "2K" as never, refs);
  assert.match(design.text, /Image 1 is the Signal Lantern .*just right of the platform door.*never a different design/);
  assert.equal(design.references.length, 1);
  const scene = project.scenes.find((s) => s.code === "SC001")!;
  const key = buildSceneKeyPrompt(project, cabin, scene as never, "2K" as never, [{ index: 1, assetId: "ast_design", role: "location", purpose: "the location design" }, { ...refs[0]!, index: 2 }]);
  assert.match(key.text, /Image 2 is the Signal Lantern/);
  const rows = buildImageChecklist({ deliverableType: "location_design", project, entityCode: cabin.code, references: [{ assetId: "ast_lantern", role: "prop", approved: true, lineage: "current" } as never] });
  const row = rows.find((r) => r.item === "set_dressing_matches_props")!;
  assert.ok(row.mustPass && row.checkable);
  assert.match(row.description, /too dark to make out is a pass, never not_visible/, "an almost-black scene key must not fail on darkness");
  assert.match(row.expected, /Signal Lantern: hanging on its iron hook/);
  assert.deepEqual(row.referenceAssetIds, ["ast_lantern"]);
});

test("attempt 2 starts with the reviewer's fix list, must-pass rows only", opts, async () => {
  const { fixLines, fixListBlock, writeQcRepairs, readQcRepairs } = await import("../../src/qc/fix-list.ts");
  const dir = mkdtempSync(join(tmpdir(), "fix-"));
  mkdirSync(join(dir, "assets", "a1"), { recursive: true });
  const report = { assetId: "a1", verdict: "fail", answers: [
    { item: "storyboard_action", mustPass: true, answer: "fail", evidence: "Expected: Tara keeps polishing. Observed: she turned." },
    { item: "costume_ISHAAN", mustPass: true, answer: "fail", evidence: "Expected soaked hair. Observed dry hair." },
    { item: "storyboard_eyeline", mustPass: false, answer: "fail", evidence: "advisory eyeline row" },
    { item: "storyboard_props", mustPass: true, answer: "pass", evidence: "lantern right" },
  ] } as never;
  writeQcRepairs(dir, "a1", [{ item: "storyboard_action", repair: "Tara stays side-on at the levers, both hands on a lever handle; she does not turn." }]);
  assert.deepEqual(Object.keys(readQcRepairs(dir, "a1")), ["storyboard_action"]);
  const lines = fixLines(report, readQcRepairs(dir, "a1"));
  assert.deepEqual(lines, ["Tara stays side-on at the levers, both hands on a lever handle; she does not turn.", "The picture must show: soaked hair."]);
  const block = fixListBlock(lines, ["storyboard_shot_size"]);
  assert.match(block, /^FIX FIRST\./);
  assert.match(block, /1\. Tara stays side-on/);
  assert.match(block, /2\. The picture must show: soaked hair\./);
  assert.match(block, /keep right .*storyboard shot size/);
  assert.doesNotMatch(block, /advisory|Observed/);
});

test("a replaced reference picture is a new request; a revision edits the accepted picture on every attempt", opts, async () => {
  const project = tls();
  const dir = mkdtempSync(join(tmpdir(), "revise-"));
  const base = { assetId: "ast_old_key", deliverableType: "scene_key", entityCode: "SC001", revision: 1, mimeType: "image/png", createdAt: "2026-12-23T10:00:00Z", lineage: "current", qcStatus: "pass" };
  const slot = { deliverableType: "scene_key", entityCode: "SC001" };
  const sentPrompts: Array<{ text: string; sent: string[] }> = [];
  const deps = {
    store: { projectDir: () => dir, listAssets: () => [], getAsset: () => base, readBytes: () => Buffer.from("png") },
  } as never;
  for (let i = 0; i < 4; i += 1) recordAttempt(deps, project, { ...slot, referenceIds: ["ast_design_v1"] });
  assert.equal(priorAttemptsForSlot(deps, project, { ...slot, referenceIds: ["ast_design_v1"] }), 4);
  assert.equal(priorAttemptsForSlot(deps, project, { ...slot, referenceIds: ["ast_design_v2"] }), 4, "a set fixed upstream does not reset the cap");
  assert.equal(versionAttemptsForSlot(deps, project, { ...slot, referenceIds: ["ast_design_v2"] }), 0);
  const budgetFile = join(dir, "attempt-budget.json");
  const capped = JSON.parse(readFileSync(budgetFile, "utf8"));
  capped["scene_key:SC001:"].total = 0;
  capped["scene_key:SC001:"].attempts = 0;
  writeFileSync(budgetFile, JSON.stringify(capped));
  requestRevision(deps, project.projectId, slot, { assetId: "ast_old_key", change: "Replace the black box lamp by the door with the brass lantern of Image 2.", reason: "set dressing differs from the prop" });
  assert.equal(pendingRevision(deps, project.projectId, slot)?.assetId, "ast_old_key");
  // A stubbed generator: record what each attempt sends, fail QC so every attempt runs.
  const run = await import("../../src/workflows/run.ts");
  const result = await run.generateDeliverableWithRepair({
    ...(deps as object),
    provider: { mock: true, generate: async (request: { prompt: string; references: Array<{ assetId: string }> }) => { sentPrompts.push({ text: request.prompt, sent: request.references.map((s) => s.assetId) }); throw new Error("stop after recording"); } },
  } as never, {
    project,
    prompt: { text: "BASE PROMPT", references: [] } as never,
    sent: [{ assetId: "ast_design_v2", role: "location", purpose: "the location design", mimeType: "image/png", bytes: Buffer.from("x") }],
    inputs: {},
    persist: { ...slot, project, projectId: project.projectId } as never,
    call: {} as never,
  }).catch((error: Error) => error);
  assert.ok(result instanceof Error, "the stub stops after the first call");
  assert.equal(sentPrompts.length, 1);
  {
    assert.match(sentPrompts[0]!.text, /^FIX FIRST\.[\s\S]*brass lantern of Image 2[\s\S]*an edit of it[\s\S]*BASE PROMPT/);
    assert.deepEqual(sentPrompts[0]!.sent, ["ast_design_v2", "ast_old_key"]);
  }
});

test("a picture right but for its light is relit as an edit, with only the scene key and itself attached", opts, async () => {
  const { relightable, relightPrompt } = await import("../../src/workflows/run.ts");
  assert.ok(relightable(["storyboard_scene_light", "storyboard_composition", "storyboard_props"]));
  assert.ok(!relightable(["storyboard_composition"]), "no light fault: not a relight");
  assert.ok(!relightable(["storyboard_scene_light", "costume_TARA"]), "a wrong costume is not fixed by light");
  assert.ok(!relightable(["storyboard_scene_light", "storyboard_set_continuity"]), "a wrong set is not fixed by light");
  const text = relightPrompt("FRAMING FIRST: medium wide. Composition: The cabin almost black. Tara reaches to the flame. Screen position: Tara centre-left. Light: night, only the red flame. Setting: India.", ["Make the cabin almost black."]);
  assert.match(text, /^FIX FIRST\./);
  assert.match(text, /EDIT of the last attached image/);
  assert.match(text, /Image 1 is the scene key/);
  assert.match(text, /The shot: The cabin almost black\. Tara reaches to the flame\./);
  assert.match(text, /Light: night, only the red flame\./);
  assert.doesNotMatch(text, /Setting: India|FRAMING FIRST/, "the short edit prompt carries no reference list that no longer matches");
});

test("the low-key grade finds the one light source and darkens by distance from it; only for one-source scenes", { skip: !hasConvert() }, async () => {
  const { isLowKeyLight, lowKeyGrade } = await import("../../src/image/low-key-grade.ts");
  assert.ok(isLowKeyLight("night, The only light is the red flame: it lifts out of the lantern and goes out, leaving darkness."));
  assert.ok(isLowKeyLight("Almost black, with only the red of the flame."));
  assert.ok(!isLowKeyLight("night, interior: the red glow of the signal lantern, supported only by a weak desk lamp."), "a scene with a second light is not graded");
  assert.ok(!isLowKeyLight("soft morning daylight through the windows"));
  const dir = mkdtempSync(join(tmpdir(), "grade-"));
  const src = join(dir, "in.png");
  im(["-size", "400x200", "xc:rgb(150,150,150)", "-fill", "rgb(255,40,20)", "-draw", "circle 340,50 350,50", src]);
  const { bytes, source } = lowKeyGrade(readFileSync(src));
  assert.ok(Math.abs(source.x - 340) <= 8 && Math.abs(source.y - 50) <= 8, `source found at ${source.x},${source.y}`);
  assert.ok(source.colour.r > source.colour.g && source.colour.r > source.colour.b, "the source is red");
  const out = join(dir, "out.png");
  writeFileSync(out, bytes);
  const at = (x: number, y: number) => im([out, "-format", `%[fx:p{${x},${y}}.r] %[fx:p{${x},${y}}.g]`, "info:"]).split(" ").map(Number);
  const [farR] = at(20, 180);
  const [nearR, nearG] = at(300, 60);
  assert.ok(farR! < 0.15, `far from the source is near black (${farR})`);
  assert.ok(nearR! > farR! * 3, "near the source stays lit");
  assert.ok(nearR! > nearG! * 1.5, "what the source lights takes its red");
});

function hasConvert(): boolean {
  for (const bin of process.platform === "win32" ? ["magick"] : ["magick", "convert"]) {
    try { execFileSync(bin, ["-version"], { stdio: "ignore" }); return true; } catch { /* next */ }
  }
  return false;
}
/** ImageMagick for the test's own fixtures: magick (v7, Windows) or convert (v6). */
function im(args: string[]): string {
  try { return execFileSync("magick", args, { encoding: "utf8" }); } catch (error) {
    if (process.platform === "win32") throw error;
    return execFileSync("convert", args, { encoding: "utf8" });
  }
}

test("a one-source scene's key must be dark; other keys get no darkness row", opts, () => {
  const project = tls();
  const rows = (code: string) => buildImageChecklist({ deliverableType: "scene_key", project, entityCode: code, references: [] }).map((r) => r.item);
  assert.ok(rows("SC003").includes("low_key_darkness"), "SC003: almost black, only the flame");
  assert.ok(!rows("SC001").includes("low_key_darkness"), "SC001 has the lantern and a desk lamp");
});
