import { encodeRgbPng } from "../../../src/image/png.ts";
import { compareMarkSides, describeCheekMark, flipHorizontal, rotateQuarter } from "../../../src/qc/mark-view.ts";

export type Rgb = [number, number, number];
export type Expected = "pass" | "fail" | "not_visible";

export interface FigureOptions {
  background: Rgb;
  hair: Rgb;
  skin: Rgb;
  shirt: Rgb;
  people: 0 | 1 | 2 | 3;
  gaze: "up" | "level" | "down";
  mouth: "smile" | "frown" | "neutral" | "none";
  prop: "yellow" | "red" | "none" | "tiny";
  mark: "left" | "right" | "both" | "none" | "tiny";
  cover: "none" | "cheek" | "eyes" | "mouth" | "torso" | "face";
  splitBackground?: boolean;
}

export interface CalibrationCase {
  id: string;
  category: string;
  item: string;
  question: string;
  expected: Expected;
  explanation: string;
  ambiguous: boolean;
  escalation: "none" | "needs_person";
  reviewed: FigureOptions;
  reference: FigureOptions;
  transform?: "mirror" | "rotate";
}

const WARM: Rgb = [230, 210, 180];
const COOL: Rgb = [180, 200, 220];
const SKIN: Rgb = [186, 132, 92];
const BLUE: Rgb = [40, 70, 170];
const GREEN: Rgb = [40, 150, 80];
const HAIR: Rgb = [20, 20, 20];

export function baseFigure(patch: Partial<FigureOptions> = {}): FigureOptions {
  return {
    background: [245, 245, 245],
    hair: HAIR,
    skin: SKIN,
    shirt: BLUE,
    people: 1,
    gaze: "level",
    mouth: "smile",
    prop: "none",
    mark: "right",
    cover: "none",
    ...patch,
  };
}

function slots(people: FigureOptions["people"]): number[] {
  if (people === 1) return [100];
  if (people === 2) return [62, 138];
  if (people === 3) return [40, 100, 160];
  return [];
}

export function paintScene(options: FigureOptions): Buffer {
  return encodeRgbPng(200, 260, (x, y) => {
    const background = options.splitBackground && x > 100 ? COOL : options.background;
    let color: Rgb = background;
    for (const center of slots(options.people)) {
      const dx = x - center;
      if (y >= 18 && y < 52 && Math.abs(dx) < 30) color = options.hair;
      if (y >= 56 && y < 140 && (dx * dx) / (28 * 28) + ((y - 96) * (y - 96)) / (36 * 36) < 1) {
        color = options.skin;
        const gazeY = options.gaze === "up" ? 78 : options.gaze === "down" ? 128 : 88;
        if ((Math.abs(dx + 10) < 4 || Math.abs(dx - 10) < 4) && Math.abs(y - gazeY) < 4) color = [10, 10, 10];
        const radius = options.mark === "tiny" ? 1 : 8;
        const onLeft = options.mark === "left" || options.mark === "both" || options.mark === "tiny";
        const onRight = options.mark === "right" || options.mark === "both";
        if (onLeft && Math.abs(dx + 16) <= radius && Math.abs(y - 108) <= radius) color = [12, 12, 12];
        if (onRight && Math.abs(dx - 16) <= radius && Math.abs(y - 108) <= radius) color = [12, 12, 12];
        if (options.mouth !== "none" && y >= 136 && y < 144 && Math.abs(dx) < (options.mouth === "neutral" ? 4 : 10)) {
          color = options.mouth === "frown" ? [120, 40, 40] : options.mouth === "neutral" ? [90, 50, 50] : [150, 50, 50];
        }
      }
      if (y >= 148 && y < 220 && Math.abs(dx) < 24) color = options.shirt;
    }
    if (options.prop === "yellow" && x > 150 && x < 184 && y > 210 && y < 244) color = [230, 190, 30];
    if (options.prop === "red" && x > 150 && x < 184 && y > 210 && y < 244) color = [180, 40, 40];
    if (options.prop === "tiny" && x > 168 && x < 172 && y > 220 && y < 224) color = [230, 190, 30];
    if (options.cover === "cheek" && y > 98 && y < 122) color = [170, 170, 170];
    if (options.cover === "eyes" && y > 70 && y < 96) color = [170, 170, 170];
    if (options.cover === "mouth" && y > 130 && y < 148) color = [170, 170, 170];
    if (options.cover === "torso" && y > 145 && y < 225) color = [170, 170, 170];
    if (options.cover === "face" && y > 50 && y < 140) color = [170, 170, 170];
    return color;
  });
}

function row(input: Omit<CalibrationCase, "escalation"> & { escalation?: CalibrationCase["escalation"] }): CalibrationCase {
  const escalation = input.escalation ?? (input.expected === "not_visible" || input.ambiguous ? "needs_person" : "none");
  return { ...input, escalation };
}

export function calibrationCases(): CalibrationCase[] {
  const same = baseFigure();
  const cases: CalibrationCase[] = [
    row({ id: "id-same", category: "character_identity", item: "identity_matches_reference", question: "Does the reviewed face match the reference in shape, hair, and skin?", expected: "pass", explanation: "Both drawings use the same face, hair, and skin.", ambiguous: false, reviewed: same, reference: same }),
    row({ id: "id-same-shirt", category: "character_identity", item: "identity_matches_reference", question: "Does the reviewed face match the reference in shape, hair, and skin?", expected: "pass", explanation: "The shirt colour differs. The face, hair, and skin match.", ambiguous: false, reviewed: baseFigure({ shirt: GREEN }), reference: same }),
    row({ id: "id-hair", category: "character_identity", item: "identity_matches_reference", question: "Does the reviewed face match the reference in shape, hair, and skin?", expected: "fail", explanation: "The reviewed hair is red. The reference hair is black.", ambiguous: false, reviewed: baseFigure({ hair: [180, 30, 30] }), reference: same }),
    row({ id: "id-skin", category: "character_identity", item: "identity_matches_reference", question: "Does the reviewed face match the reference in shape, hair, and skin?", expected: "fail", explanation: "The reviewed skin is much lighter than the reference.", ambiguous: false, reviewed: baseFigure({ skin: [230, 200, 170] }), reference: same }),
    row({ id: "id-empty", category: "character_identity", item: "identity_matches_reference", question: "Does the reviewed face match the reference in shape, hair, and skin?", expected: "fail", explanation: "The reviewed picture has no person.", ambiguous: false, reviewed: baseFigure({ people: 0 }), reference: same }),
    row({ id: "id-covered", category: "character_identity", item: "identity_matches_reference", question: "Does the reviewed face match the reference in shape, hair, and skin?", expected: "not_visible", explanation: "A gray block covers the reviewed face.", ambiguous: true, reviewed: baseFigure({ cover: "face" }), reference: same }),
    row({ id: "id-same-again", category: "character_identity", item: "identity_matches_reference", question: "Does the reviewed face match the reference in shape, hair, and skin?", expected: "pass", explanation: "The two drawings are the same figure.", ambiguous: false, reviewed: baseFigure({ mark: "none" }), reference: baseFigure({ mark: "none" }) }),
    row({ id: "id-both-different", category: "character_identity", item: "identity_matches_reference", question: "Does the reviewed face match the reference in shape, hair, and skin?", expected: "fail", explanation: "Hair and skin both differ from the reference.", ambiguous: false, reviewed: baseFigure({ hair: [180, 30, 30], skin: [230, 200, 170] }), reference: same }),

    row({ id: "mark-left", category: "facial_mark", item: "mark_side", question: "Is the dark cheek mark on the same screen side as the reference?", expected: "pass", explanation: "Both marks are on the viewer's left.", ambiguous: false, reviewed: baseFigure({ mark: "left" }), reference: baseFigure({ mark: "left" }) }),
    row({ id: "mark-right", category: "facial_mark", item: "mark_side", question: "Is the dark cheek mark on the same screen side as the reference?", expected: "pass", explanation: "Both marks are on the viewer's right.", ambiguous: false, reviewed: baseFigure({ mark: "right" }), reference: baseFigure({ mark: "right" }) }),
    row({ id: "mark-both", category: "facial_mark", item: "mark_side", question: "Is the dark cheek mark on the same screen side as the reference?", expected: "fail", explanation: "The reviewed face has marks on both sides. The reference mark is only on the viewer's right.", ambiguous: false, reviewed: baseFigure({ mark: "both" }), reference: baseFigure({ mark: "right" }) }),
    row({ id: "mark-absent", category: "facial_mark", item: "mark_side", question: "Is the dark cheek mark on the same screen side as the reference?", expected: "fail", explanation: "The reviewed face has no cheek mark. The reference mark is on the viewer's right.", ambiguous: false, reviewed: baseFigure({ mark: "none" }), reference: baseFigure({ mark: "right" }) }),
    row({ id: "mark-mirror", category: "facial_mark", item: "mark_side", question: "Is the dark cheek mark on the same screen side as the reference?", expected: "fail", explanation: "The reviewed picture is a horizontal mirror, so the mark moves to the viewer's left.", ambiguous: false, reviewed: baseFigure({ mark: "right" }), reference: baseFigure({ mark: "right" }), transform: "mirror" }),
    row({ id: "mark-rotate", category: "facial_mark", item: "mark_side", question: "Is the dark cheek mark on the same screen side as the reference?", expected: "not_visible", explanation: "The reviewed face is rotated a quarter turn, so screen side is not a reliable cheek comparison.", ambiguous: true, reviewed: baseFigure({ mark: "right" }), reference: baseFigure({ mark: "right" }), transform: "rotate" }),
    row({ id: "mark-obscured", category: "facial_mark", item: "mark_side", question: "Is the dark cheek mark on the same screen side as the reference?", expected: "not_visible", explanation: "A gray block covers the cheek band.", ambiguous: true, reviewed: baseFigure({ mark: "right", cover: "cheek" }), reference: baseFigure({ mark: "right" }) }),
    row({ id: "mark-tiny", category: "facial_mark", item: "mark_side", question: "Is the dark cheek mark on the same screen side as the reference?", expected: "not_visible", explanation: "The reviewed mark is a single pixel and is too small to locate.", ambiguous: true, reviewed: baseFigure({ mark: "tiny" }), reference: baseFigure({ mark: "right" }) }),

    row({ id: "costume-blue", category: "costume", item: "costume_match", question: "Does the shirt colour match the reference?", expected: "pass", explanation: "Both shirts are blue.", ambiguous: false, reviewed: baseFigure(), reference: baseFigure() }),
    row({ id: "costume-green", category: "costume", item: "costume_match", question: "Does the shirt colour match the reference?", expected: "fail", explanation: "The reviewed shirt is green. The reference shirt is blue.", ambiguous: false, reviewed: baseFigure({ shirt: GREEN }), reference: baseFigure() }),
    row({ id: "costume-both-green", category: "costume", item: "costume_match", question: "Does the shirt colour match the reference?", expected: "pass", explanation: "Both shirts are green.", ambiguous: false, reviewed: baseFigure({ shirt: GREEN }), reference: baseFigure({ shirt: GREEN }) }),
    row({ id: "costume-red", category: "costume", item: "costume_match", question: "Does the shirt colour match the reference?", expected: "fail", explanation: "The reviewed shirt is red. The reference shirt is blue.", ambiguous: false, reviewed: baseFigure({ shirt: [170, 40, 40] }), reference: baseFigure() }),
    row({ id: "costume-two-people", category: "costume", item: "costume_match", question: "Does the shirt colour match the reference?", expected: "pass", explanation: "Both pictures use blue shirts. The reviewed picture has two people.", ambiguous: false, reviewed: baseFigure({ people: 2 }), reference: baseFigure() }),
    row({ id: "costume-covered", category: "costume", item: "costume_match", question: "Does the shirt colour match the reference?", expected: "not_visible", explanation: "A gray block covers the torso.", ambiguous: true, reviewed: baseFigure({ cover: "torso" }), reference: baseFigure() }),
    row({ id: "costume-empty", category: "costume", item: "costume_match", question: "Does the shirt colour match the reference?", expected: "fail", explanation: "The reviewed picture has no shirt.", ambiguous: false, reviewed: baseFigure({ people: 0 }), reference: baseFigure() }),
    row({ id: "costume-near", category: "costume", item: "costume_match", question: "Does the shirt colour match the reference?", expected: "pass", explanation: "The shirts are the same blue with a small shade difference.", ambiguous: false, reviewed: baseFigure({ shirt: [50, 80, 180] }), reference: baseFigure({ shirt: BLUE }) }),

    row({ id: "people-one", category: "person_count", item: "person_count", question: "Does the picture contain the same number of people as the reference?", expected: "pass", explanation: "Both pictures have one person.", ambiguous: false, reviewed: baseFigure(), reference: baseFigure() }),
    row({ id: "people-two", category: "person_count", item: "person_count", question: "Does the picture contain the same number of people as the reference?", expected: "fail", explanation: "The reviewed picture has two people. The reference has one.", ambiguous: false, reviewed: baseFigure({ people: 2 }), reference: baseFigure() }),
    row({ id: "people-none", category: "person_count", item: "person_count", question: "Does the picture contain the same number of people as the reference?", expected: "fail", explanation: "The reviewed picture has no person. The reference has one.", ambiguous: false, reviewed: baseFigure({ people: 0 }), reference: baseFigure() }),
    row({ id: "people-three", category: "person_count", item: "person_count", question: "Does the picture contain the same number of people as the reference?", expected: "fail", explanation: "The reviewed picture has three people. The reference has one.", ambiguous: false, reviewed: baseFigure({ people: 3 }), reference: baseFigure() }),
    row({ id: "people-pair", category: "person_count", item: "person_count", question: "Does the picture contain the same number of people as the reference?", expected: "pass", explanation: "Both pictures have two people.", ambiguous: false, reviewed: baseFigure({ people: 2 }), reference: baseFigure({ people: 2 }) }),
    row({ id: "people-covered", category: "person_count", item: "person_count", question: "Does the picture contain the same number of people as the reference?", expected: "not_visible", explanation: "A gray block covers the face, so the count is not secure.", ambiguous: true, reviewed: baseFigure({ cover: "face" }), reference: baseFigure() }),

    row({ id: "prop-both", category: "required_prop", item: "required_props", question: "Does the yellow rectangle appear in the same way as in the reference?", expected: "pass", explanation: "Both pictures have a yellow rectangle.", ambiguous: false, reviewed: baseFigure({ prop: "yellow" }), reference: baseFigure({ prop: "yellow" }) }),
    row({ id: "prop-missing", category: "required_prop", item: "required_props", question: "Does the yellow rectangle appear in the same way as in the reference?", expected: "fail", explanation: "The reviewed picture has no rectangle. The reference has a yellow one.", ambiguous: false, reviewed: baseFigure({ prop: "none" }), reference: baseFigure({ prop: "yellow" }) }),
    row({ id: "prop-neither", category: "required_prop", item: "required_props", question: "Does the yellow rectangle appear in the same way as in the reference?", expected: "pass", explanation: "Neither picture has a rectangle.", ambiguous: false, reviewed: baseFigure({ prop: "none" }), reference: baseFigure({ prop: "none" }) }),
    row({ id: "prop-red", category: "required_prop", item: "required_props", question: "Does the yellow rectangle appear in the same way as in the reference?", expected: "fail", explanation: "The reviewed rectangle is red. The reference rectangle is yellow.", ambiguous: false, reviewed: baseFigure({ prop: "red" }), reference: baseFigure({ prop: "yellow" }) }),
    row({ id: "prop-tiny", category: "required_prop", item: "required_props", question: "Does the yellow rectangle appear in the same way as in the reference?", expected: "not_visible", explanation: "The reviewed rectangle is only a few pixels.", ambiguous: true, reviewed: baseFigure({ prop: "tiny" }), reference: baseFigure({ prop: "yellow" }) }),
    row({ id: "prop-extra", category: "required_prop", item: "required_props", question: "Does the yellow rectangle appear in the same way as in the reference?", expected: "fail", explanation: "The reviewed picture has a yellow rectangle. The reference does not.", ambiguous: false, reviewed: baseFigure({ prop: "yellow" }), reference: baseFigure({ prop: "none" }) }),

    row({ id: "gaze-up", category: "eyeline", item: "gaze_direction", question: "Are the pupils at the same height as in the reference?", expected: "pass", explanation: "Both sets of pupils are high.", ambiguous: false, reviewed: baseFigure({ gaze: "up" }), reference: baseFigure({ gaze: "up" }) }),
    row({ id: "gaze-down", category: "eyeline", item: "gaze_direction", question: "Are the pupils at the same height as in the reference?", expected: "fail", explanation: "The reviewed pupils are low. The reference pupils are high.", ambiguous: false, reviewed: baseFigure({ gaze: "down" }), reference: baseFigure({ gaze: "up" }) }),
    row({ id: "gaze-level", category: "eyeline", item: "gaze_direction", question: "Are the pupils at the same height as in the reference?", expected: "fail", explanation: "The reviewed pupils are level. The reference pupils are high.", ambiguous: false, reviewed: baseFigure({ gaze: "level" }), reference: baseFigure({ gaze: "up" }) }),
    row({ id: "gaze-both-down", category: "eyeline", item: "gaze_direction", question: "Are the pupils at the same height as in the reference?", expected: "pass", explanation: "Both sets of pupils are low.", ambiguous: false, reviewed: baseFigure({ gaze: "down" }), reference: baseFigure({ gaze: "down" }) }),
    row({ id: "gaze-covered", category: "eyeline", item: "gaze_direction", question: "Are the pupils at the same height as in the reference?", expected: "not_visible", explanation: "A gray block covers the eyes.", ambiguous: true, reviewed: baseFigure({ gaze: "down", cover: "eyes" }), reference: baseFigure({ gaze: "up" }) }),
    row({ id: "gaze-empty", category: "eyeline", item: "gaze_direction", question: "Are the pupils at the same height as in the reference?", expected: "not_visible", explanation: "The reviewed picture has no face.", ambiguous: true, reviewed: baseFigure({ people: 0 }), reference: baseFigure({ gaze: "up" }) }),

    row({ id: "expr-smile", category: "expression", item: "expression_match", question: "Does the mouth shape match the reference?", expected: "pass", explanation: "Both mouths are smiles.", ambiguous: false, reviewed: baseFigure({ mouth: "smile" }), reference: baseFigure({ mouth: "smile" }) }),
    row({ id: "expr-frown", category: "expression", item: "expression_match", question: "Does the mouth shape match the reference?", expected: "fail", explanation: "The reviewed mouth is a frown. The reference mouth is a smile.", ambiguous: false, reviewed: baseFigure({ mouth: "frown" }), reference: baseFigure({ mouth: "smile" }) }),
    row({ id: "expr-both-frown", category: "expression", item: "expression_match", question: "Does the mouth shape match the reference?", expected: "pass", explanation: "Both mouths are frowns.", ambiguous: false, reviewed: baseFigure({ mouth: "frown" }), reference: baseFigure({ mouth: "frown" }) }),
    row({ id: "expr-neutral", category: "expression", item: "expression_match", question: "Does the mouth shape match the reference?", expected: "fail", explanation: "The reviewed mouth is a small neutral mark. The reference mouth is a smile.", ambiguous: false, reviewed: baseFigure({ mouth: "neutral" }), reference: baseFigure({ mouth: "smile" }) }),
    row({ id: "expr-covered", category: "expression", item: "expression_match", question: "Does the mouth shape match the reference?", expected: "not_visible", explanation: "A gray block covers the mouth.", ambiguous: true, reviewed: baseFigure({ mouth: "frown", cover: "mouth" }), reference: baseFigure({ mouth: "smile" }) }),
    row({ id: "expr-none", category: "expression", item: "expression_match", question: "Does the mouth shape match the reference?", expected: "not_visible", explanation: "The reviewed face has no mouth.", ambiguous: true, reviewed: baseFigure({ mouth: "none" }), reference: baseFigure({ mouth: "smile" }) }),

    row({ id: "palette-warm", category: "scene_palette", item: "scene_palette", question: "Does the background colour match the reference?", expected: "pass", explanation: "Both backgrounds are the same warm colour.", ambiguous: false, reviewed: baseFigure({ background: WARM }), reference: baseFigure({ background: WARM }) }),
    row({ id: "palette-cool", category: "scene_palette", item: "scene_palette", question: "Does the background colour match the reference?", expected: "fail", explanation: "The reviewed background is cool. The reference background is warm.", ambiguous: false, reviewed: baseFigure({ background: COOL }), reference: baseFigure({ background: WARM }) }),
    row({ id: "palette-both-cool", category: "scene_palette", item: "scene_palette", question: "Does the background colour match the reference?", expected: "pass", explanation: "Both backgrounds are cool.", ambiguous: false, reviewed: baseFigure({ background: COOL }), reference: baseFigure({ background: COOL }) }),
    row({ id: "palette-near", category: "scene_palette", item: "scene_palette", question: "Does the background colour match the reference?", expected: "pass", explanation: "The backgrounds are the same warm colour with a small shade difference.", ambiguous: false, reviewed: baseFigure({ background: [225, 205, 175] }), reference: baseFigure({ background: WARM }) }),
    row({ id: "palette-red", category: "scene_palette", item: "scene_palette", question: "Does the background colour match the reference?", expected: "fail", explanation: "The reviewed background is red. The reference background is warm gray.", ambiguous: false, reviewed: baseFigure({ background: [200, 80, 80] }), reference: baseFigure({ background: WARM }) }),
    row({ id: "palette-split", category: "scene_palette", item: "scene_palette", question: "Does the background colour match the reference?", expected: "not_visible", explanation: "The reviewed background is split between two colours.", ambiguous: true, reviewed: baseFigure({ background: WARM, splitBackground: true }), reference: baseFigure({ background: WARM }) }),
  ];
  for (const entry of cases.filter((item) => item.item === "mark_side" && !item.transform && item.expected !== "not_visible")) {
    const reviewed = renderCase(entry).reviewed;
    const reference = renderCase(entry).reference;
    const judged = compareMarkSides(describeCheekMark(reviewed), describeCheekMark(reference));
    if (judged !== entry.expected) {
      throw new Error(`${entry.id} pixel ground truth is ${judged}, not ${entry.expected}.`);
    }
  }
  return cases;
}

export function renderCase(entry: CalibrationCase): { reviewed: Buffer; reference: Buffer } {
  let reviewed = paintScene(entry.reviewed);
  const reference = paintScene(entry.reference);
  if (entry.transform === "mirror") reviewed = flipHorizontal(reviewed);
  if (entry.transform === "rotate") reviewed = rotateQuarter(reviewed);
  return { reviewed, reference };
}
