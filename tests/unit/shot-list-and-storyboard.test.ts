import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateShotList } from "../../src/look/shot-list.ts";
import { storyboardBrief } from "../../src/prompts/storyboard-brief.ts";
import { buildStoryboardPrompt } from "../../src/prompts/recipes.ts";
import { buildImageChecklist } from "../../src/qc/checklist-v2.ts";
import { expectedAspectRatioForDeliverable } from "../../src/qc/entity-binding.ts";
import { resolveTaskQcMetadata } from "../../src/qc/task-qc-registry.ts";
import { reviewRulesForTask } from "../../src/qc/review-rules.ts";
import { qcReportSchema } from "../../src/schemas.ts";

const project = JSON.parse(readFileSync("fixtures/PRJ_1147_CALL/project.json", "utf8"));
const shot = (code: string) => project.shots.find((s: { code: string }) => s.code === code);
const clone = () => JSON.parse(JSON.stringify(project));

test("the PRJ_1147 shot list passes shot-list QC and storyboards only marked shots", () => {
  const report = validateShotList(project);
  assert.deepEqual(report.errors, []);
  assert.equal(report.shots, 27);
  assert.equal(report.storyboardFrames, 11);
  assert.ok(project.shots.filter((s: { needsImage: boolean }) => s.needsImage).every((s: { storyboardReason?: string }) => s.storyboardReason));
});

test("shot-list QC refuses cast, looks, props and locations the scene does not have", () => {
  const bad = clone();
  const s = bad.shots.find((x: { code: string }) => x.code === "SH002_01");
  s.characterCodes = ["MEERA", "VIKRAM"];
  s.costumeCodes = ["MEERA_LOOK_01", "ANANYA_LOOK_01"];
  s.propCodes = ["PROP_HOSPITAL_BED"];
  s.locationCode = "LOC_POLICE_STATION";
  const rules = new Set(validateShotList(bad).errors.filter((e) => e.shot === "SH002_01").map((e) => e.rule));
  for (const rule of ["cast_on_screen_in_scene", "look_belongs_to_character", "prop_in_scene", "location_matches_scene", "screen_position_names_everyone"]) {
    assert.ok(rules.has(rule), `expected ${rule}`);
  }
});

test("shot-list QC requires a reason, the exact words, and a real match-cut target", () => {
  const bad = clone();
  const a = bad.shots.find((x: { code: string }) => x.code === "SH001_02");
  delete a.textInFrame;
  const b = bad.shots.find((x: { code: string }) => x.code === "SH009_01");
  b.matchCutWith = "SH999_99";
  const c = bad.shots.find((x: { code: string }) => x.code === "SH002_02");
  c.needsImage = true;
  const rules = validateShotList(bad).errors.map((e) => `${e.shot}:${e.rule}`);
  assert.ok(rules.includes("SH001_02:text_in_frame_words"));
  assert.ok(rules.includes("SH009_01:match_cut_target"));
  assert.ok(rules.includes("SH002_02:storyboard_reason"));
});

test("the storyboard brief names each person's look for this scene without placeholders", () => {
  const brief = storyboardBrief(project, shot("SH007_01"));
  assert.equal(brief.people.length, 2);
  assert.doesNotMatch(brief.peopleLine, /as described in/i);
  const rohan = brief.people.find((p) => p.code === "ROHAN")!;
  assert.match(rohan.garments, /hospital gown/);
  assert.doesNotMatch(rohan.garments, /SC004|SC009/);
  assert.match(brief.storyExpected, /2011/);
});

test("the storyboard prompt carries the required words, the scene light and the frame ratio", () => {
  const prompt = buildStoryboardPrompt(project, shot("SH001_02"), "1K", []);
  assert.match(prompt.text, /exactly: "INCOMING CALL – UNKNOWN NUMBER, 11:46 PM"/);
  assert.match(prompt.text, /Light: night/);
  assert.equal(prompt.aspectRatio, project.filmStyle.sceneAspectRatio);
  assert.match(buildStoryboardPrompt(project, shot("SH004_02"), "1K", []).text, /No captions/);
  assert.match(buildStoryboardPrompt(project, shot("SH006_02"), "1K", []).text, /Copy the printed text of Rohan.s Case File and Witness statement exactly/);
  const docRow = buildImageChecklist({ deliverableType: "storyboard_frame", project, entityCode: "SH006_02", shotCode: "SH006_02", references: [] }).find((c) => c.item === "storyboard_text")!;
  assert.match(docRow.expected, /correctly spelled and consistent with the prop picture/);
  assert.doesNotMatch(docRow.expected, /illegible|Copy the printed/, "a generation hint is never a QC requirement");
});

test("storyboard QC has its own task rules, checklist, ratio and stored task type", () => {
  assert.deepEqual(resolveTaskQcMetadata("storyboard_frame"), { taskType: "storyboard_frame", checklistVersion: "storyboard_v1" });
  assert.match(reviewRulesForTask("storyboard_frame").task, /storyboard_frame/);
  assert.equal(expectedAspectRatioForDeliverable("storyboard_frame"), "16:9");
  assert.ok(qcReportSchema.shape.taskType.safeParse("storyboard_frame").success);
});

test("storyboard checklist: one identity and one look row per person, bound to that person's pictures", () => {
  const ref = (assetId: string, role: string, entityCode: string, view?: string) => ({ assetId, sha256: "x", role, approved: true, lineage: "current" as const, deliverableType: "character_reference_sheet", view, entityCode });
  const references = [
    ref("a_front", "character_identity", "ANANYA_YOUNG", "front"),
    ref("r_front", "character_identity", "ROHAN", "front"),
    ref("a_look", "approved_costume", "ANANYA_YOUNG_LOOK_01"),
    ref("r_look", "approved_costume", "ROHAN_LOOK_01"),
    ref("sc", "scene_key", "SC004"),
  ];
  const checklist = buildImageChecklist({ deliverableType: "storyboard_frame", project, entityCode: "SH004_02", shotCode: "SH004_02", references });
  const row = (id: string) => checklist.find((c) => c.item === id)!;
  assert.deepEqual(row("identity_ANANYA_YOUNG").referenceAssetIds, ["a_front"]);
  assert.deepEqual(row("identity_ROHAN").referenceAssetIds, ["r_front"]);
  assert.deepEqual(row("costume_ROHAN").referenceAssetIds, ["r_look"]);
  assert.ok(row("storyboard_people_count").mustPass);
  assert.ok(row("storyboard_screen_positions").mustPass);
  assert.equal(row("storyboard_eyeline").mustPass, false);
  assert.match(row("storyboard_text").expected, /No caption, subtitle/);
  assert.equal(row("no_unwanted_text").mustPass, false, "margin heuristics are advisory on film frames");
});

test("storyboard QC packet: binds the shot by its code and measures colour against the scene key", async () => {
  const { getQcPacketForAsset } = await import("../../src/qc/get-qc-packet-for-asset.ts");
  const { encodeRgbPng } = await import("../../src/image/png.ts");
  const record = (assetId: string, deliverableType: string, entityCode: string, rgb: [number, number, number], refs: string[] = [], view?: string) => ({
    asset: { assetId, projectId: project.projectId, deliverableType, entityCode, view, sha256: assetId.padEnd(64, "0").slice(0, 64), mimeType: "image/png", lineage: "current", qcStatus: "pass", referenceAssetIds: refs, approval: { state: "pending" }, workflowState: "clear" },
    bytes: encodeRgbPng(32, 18, () => rgb),
  });
  const items = [
    record("ast_scene", "scene_key", "SC002", [60, 70, 80]),
    record("ast_board", "storyboard_frame", "SH002_01", [64, 72, 80], ["ast_scene"], "SH002_01"),
  ];
  const byId = new Map(items.map((i) => [i.asset.assetId, i]));
  const store = {
    getAsset: (_p: string, id: string) => byId.get(id)!.asset,
    readBytes: (a: { assetId: string }) => byId.get(a.assetId)!.bytes,
    projectDir: () => "/nonexistent",
    listAssets: () => items.map((i) => i.asset),
  };
  const built = getQcPacketForAsset({ store: store as never, project, asset: byId.get("ast_board")!.asset as never, semanticReviewerMode: "defer_to_agent" });
  assert.equal(built.taskType, "storyboard_frame");
  assert.ok(built.checklist.some((row) => row.item === "identity_MEERA"), "the shot card was found from the frame's code");
  const colour = built.technical.find((row) => row.item === "colour_match") as { result?: string; status?: string };
  assert.equal(colour.result ?? colour.status, "pass");
  assert.ok(built.images.some((image) => image.label.startsWith("reference:SC002:")));
});

test("close shots: framing comes first, scene key is light-only, inserts make identity advisory", async () => {
  const { framingGuide, isCloseShot } = await import("../../src/prompts/storyboard-brief.ts");
  assert.ok(isCloseShot("close-up insert over the shoulder"));
  assert.ok(isCloseShot("medium close-up"));
  assert.equal(isCloseShot("medium two-shot"), false);
  const prompt = buildStoryboardPrompt(project, shot("SH001_04"), "1K", []);
  assert.match(prompt.text, /^FRAMING FIRST: medium close-up\. The person is cut at mid-chest/);
  assert.match(prompt.text, /Very shallow depth of field, as from a wide-open aperture/);
  assert.match(framingGuide(shot("SH002_01")), /cut at the waist or hips/);
  const checklist = buildImageChecklist({ deliverableType: "storyboard_frame", project, entityCode: "SH003_02", shotCode: "SH003_02", references: [] });
  assert.equal(checklist.find((c) => c.item === "identity_ANANYA")!.mustPass, false);
  assert.equal(checklist.find((c) => c.item === "costume_ANANYA")!.mustPass, true);
});

test("keyframes: own QC task, the shot's rows plus the frame requirement, and the shot brief in the prompt", async () => {
  const { buildFirstKeyframePrompt } = await import("../../src/prompts/recipes.ts");
  assert.deepEqual(resolveTaskQcMetadata("keyframe_first"), { taskType: "keyframe", checklistVersion: "keyframe_v1" });
  assert.deepEqual(resolveTaskQcMetadata("frame_patch"), { taskType: "keyframe", checklistVersion: "keyframe_v1" });
  assert.match(reviewRulesForTask("keyframe").task, /keyframe_requirement/);
  assert.ok(qcReportSchema.shape.taskType.safeParse("keyframe").success);
  const withFrame = { ...project, keyframes: [{ shotCode: "SH004_02", position: "first", requirement: "Young Ananya already turned towards Rohan, mid-shout." }] };
  const checklist = buildImageChecklist({ deliverableType: "keyframe_first", project: withFrame, entityCode: "SH004_02", shotCode: "SH004_02", expressionId: "first", references: [] });
  assert.match(checklist.find((c) => c.item === "keyframe_requirement")!.expected, /mid-shout/);
  assert.ok(checklist.some((c) => c.item === "identity_ROHAN"));
  assert.equal(checklist.some((c) => c.item === "storyboard_match_cut"), false);
  const prompt = buildFirstKeyframePrompt(withFrame, "Young Ananya already turned towards Rohan, mid-shout.", "1K", [], shot("SH004_02"));
  assert.match(prompt.text, /^FRAMING FIRST: medium two-shot/);
  assert.match(prompt.text, /Exactly 2 named people/);
});

test("shot extras: an unnamed figure the action needs is in the prompt and the people-count row", () => {
  const card = { ...shot("SH009_01"), extras: ["the motorcycle rider in a helmet, face hidden"] };
  const prompt = buildStoryboardPrompt(project, card, "1K", []);
  assert.match(prompt.text, /unnamed and not a cast member: the motorcycle rider/);
  const withCard = { ...project, shots: project.shots.map((s) => (s.code === "SH009_01" ? card : s)) };
  const row = buildImageChecklist({ deliverableType: "storyboard_frame", project: withCard, entityCode: "SH009_01", shotCode: "SH009_01", references: [] }).find((c) => c.item === "storyboard_people_count")!;
  assert.match(row.expected, /motorcycle rider/);
  assert.equal(buildImageChecklist({ deliverableType: "storyboard_frame", project: withCard, entityCode: "SH009_01", shotCode: "SH009_01", references: [] }).some((c) => c.item === "identity_RIDER"), false);
});

test("shot frames: a passed storyboard_text overrules an advisory corner-mark measurement, not a must-pass one", async () => {
  const { overruleAdvisoryTextFlags } = await import("../../src/qc/enforce.ts");
  const answers = [
    { item: "storyboard_text", answer: "pass", mustPass: true, evidence: "No captions, logos or watermark." },
    { item: "no_watermark", answer: "fail", mustPass: false, evidence: "A high-contrast mark was measured in a corner." },
    { item: "storyboard_shot_size", answer: "fail", mustPass: true, evidence: "Wide, not a close-up." },
  ];
  const out = overruleAdvisoryTextFlags(answers);
  assert.equal(out.find((a) => a.item === "no_watermark")!.answer, "not_applicable");
  assert.equal(out.find((a) => a.item === "storyboard_shot_size")!.answer, "fail");
  const textFailed = overruleAdvisoryTextFlags(answers.map((a) => (a.item === "storyboard_text" ? { ...a, answer: "fail" } : a)));
  assert.equal(textFailed.find((a) => a.item === "no_watermark")!.answer, "fail");
});

test("focus is its own advisory row; colour_match is advisory on close shots; night interiors name the window", () => {
  const card = { ...shot("SH001_04"), focus: "The photograph is sharp; Ananya behind it is soft." };
  const withCard = { ...project, shots: project.shots.map((s) => (s.code === "SH001_04" ? card : s)) };
  const refs = [{ assetId: "ast_key", sha256: "x", role: "scene_key", approved: true, lineage: "current", deliverableType: "scene_key", entityCode: "SC001" }] as never;
  const rows = buildImageChecklist({ deliverableType: "storyboard_frame", project: withCard, entityCode: "SH001_04", shotCode: "SH001_04", references: refs });
  assert.equal(rows.find((c) => c.item === "storyboard_focus")!.mustPass, false);
  assert.equal(rows.find((c) => c.item === "colour_match")!.mustPass, false, "medium close-up: measured colour is advisory");
  const wide = buildImageChecklist({ deliverableType: "storyboard_frame", project, entityCode: "SH002_01", shotCode: "SH002_01", references: refs });
  assert.equal(wide.find((c) => c.item === "colour_match")!.mustPass, true, "wider shots keep the measured colour check");
  const prompt = buildStoryboardPrompt(withCard, card, "1K", []).text;
  assert.match(prompt, /Focus: The photograph is sharp/);
  assert.match(prompt, /Every window and every doorway to the outside shows black night/);
});

test("storyboard_focus is a note: its fail never changes the verdict", async () => {
  const { verdictFrom } = await import("../../src/qc/review.ts");
  assert.equal(verdictFrom([{ item: "storyboard_composition", mustPass: true, answer: "pass" }, { item: "storyboard_focus", mustPass: false, answer: "fail" }]), "pass");
  assert.equal(verdictFrom([{ item: "storyboard_eyeline", mustPass: false, answer: "fail" }]), "fix", "other advisory rows still give fix");
});

test("vehicle props: the same no-lettering rule in the prop recipe and in storyboard frames", async () => {
  const { buildPropPrompt } = await import("../../src/prompts/recipes.ts");
  const truck = project.props.find((p) => p.code === "PROP_PASSING_TRUCK")!;
  assert.match(buildPropPrompt(project, truck, "1K").text, /no letters, words, numbers or script anywhere on the vehicle/);
  assert.match(buildStoryboardPrompt(project, shot("SH004_03"), "1K", []).text, /no letters, words, numbers or script anywhere on the vehicle/);
  const phone = project.props.find((p) => p.code === "PROP_ANANYA_PHONE")!;
  assert.doesNotMatch(buildPropPrompt(project, phone, "1K").text, /anywhere on the vehicle/);
});

test("QC packet id changes when a rule's wording changes, so a re-QC gets its own review record", async () => {
  const { packetFingerprint } = await import("../../src/qc/independent.ts");
  const base = { level: "image_asset", targetId: "t", reviewer: "qc-reviewer", sawGenerationPrompt: false, semanticAvailable: true, semanticStatus: "available", asset: { assetId: "a", sha256: "s", inputsHash: "h", revision: 1, lineage: "current" }, references: [], technical: [], images: [] } as never as Parameters<typeof packetFingerprint>[0];
  const row = { item: "storyboard_text", description: "old wording", expected: "x", source: "s", mustPass: true, checkable: true, kind: "composition", referenceAssetIds: [] } as const;
  const a = packetFingerprint({ ...base, checklist: [row] } as never);
  const b = packetFingerprint({ ...base, checklist: [{ ...row, description: "new wording" }] } as never);
  assert.notEqual(a, b);
});
