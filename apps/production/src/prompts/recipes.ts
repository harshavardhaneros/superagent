import { createHash } from "node:crypto";
import { locationStoryContext, propStoryContext, sceneStoryContext } from "./story-context.ts";
import { framingGuide, isCloseShot, isVehicleProp, storyboardBrief, VEHICLE_LETTERING_LINE, windowLine } from "./storyboard-brief.ts";
import { isPlaceholderFact, meaningfulFacts, propRequiresVisibleText, splitCostumeGarments } from "../qc/entity-binding.ts";
import {
  builtPromptSchema,
  type AspectRatio,
  type BuiltPrompt,
  type Character,
  type Costume,
  type ImageSize,
  type Location,
  type ProjectFixture,
  type PromptReference,
  type Prop,
  type RecipeId,
  type SceneKeyBrief,
  type StoryboardShot,
} from "../schemas.ts";

export const RECIPE_VERSION = "1.2.0";

const TECHNICAL = [
  { item: "image_readable", mustPass: true, kind: "technical" as const },
  { item: "aspect_ratio", mustPass: true, kind: "technical" as const },
  { item: "not_blank", mustPass: true, kind: "technical" as const },
  { item: "no_unwanted_text", mustPass: true, kind: "technical" as const },
  { item: "no_watermark", mustPass: true, kind: "technical" as const },
];

/** What the shot asks the reviewer to judge. This is checklist criteria, not a generation prompt. */
export const EXPRESSION_TARGET: Record<string, string> = {
  neutral: "Relaxed, natural face without a strong emotion. A neutral mouth and a natural gaze.",
  "just noticed": "A recognisable moment of noticing: a subtle change in the eyes, brows, or mouth. Not shock and not fear.",
  "looking down": "The gaze is directed downward. Require a head tilt only when the shot text says the head moves. This eyeline does not mandate a tilt.",
};

/** Expression checklist. Identity is separate from whether the expression matches the shot. */
export function expressionQcItems(label: string): BuiltPrompt["qcItems"] {
  const expressionItem = label === "looking down" ? "expression_looking_down" : label === "just noticed" ? "expression_noticing" : "expression_neutral";
  return [
    ...TECHNICAL,
    { item: expressionItem, mustPass: true, kind: "continuity" },
    { item: "head_direction", mustPass: false, kind: "composition" },
    { item: "identity_matches_reference", mustPass: true, kind: "identity" },
    { item: "mark_side", mustPass: true, kind: "identity" },
    { item: "hair_style", mustPass: true, kind: "identity" },
    { item: "skin_tone", mustPass: true, kind: "identity" },
    { item: "eye_colour", mustPass: true, kind: "identity" },
    { item: "age_appearance", mustPass: true, kind: "identity" },
    { item: "person_count", mustPass: true, kind: "identity" },
    { item: "framing", mustPass: true, kind: "composition" },
  ];
}

export function screenSideWhenFacingCamera(ownSide: "left" | "right" | "center" | "unspecified"): string {
  if (ownSide === "left") return "screen-right when the character faces the camera";
  if (ownSide === "right") return "screen-left when the character faces the camera";
  if (ownSide === "center") return "the centre of the face";
  return "the side named in the description";
}

function styleLine(project: ProjectFixture): string {
  const forbid = project.filmStyle.forbid.length ? ` Do not include ${project.filmStyle.forbid.join(", ")}.` : "";
  return `${project.filmStyle.vocabulary}${forbid}`;
}

export function ownWords(character: { presentation: string }): { subject: "She" | "He"; possessive: "her" | "his" } {
  return /\b(man|boy|male)\b/i.test(character.presentation)
    ? { subject: "He", possessive: "his" }
    : { subject: "She", possessive: "her" };
}

function marksFacingCamera(character: Character): string {
  if (!character.marks.length) return "No identifying mark is specified.";
  const { subject, possessive } = ownWords(character);
  return character.marks
    .map((mark) => {
      if (mark.ownSide === "left" || mark.ownSide === "right") {
        const screen = screenSideWhenFacingCamera(mark.ownSide);
        const opposite = mark.ownSide === "left" ? "right" : "left";
        if (mark.placement === "eyebrow") {
          return [
            `${mark.description}.`,
            `A clearly discernible but natural-looking scar runs through ${possessive} anatomical own-${mark.ownSide} eyebrow.`,
            `When ${subject.toLowerCase()} faces the camera, that eyebrow is on ${screen}.`,
            `Do not mirror or move the scar to ${possessive} own-${opposite} eyebrow.`,
            `Do not substitute shadow, eyebrow hair, or lighting for a scar.`,
          ].join(" ");
        }
        return `${mark.description}, on ${possessive} own ${mark.ownSide} ${mark.placement}, which appears on ${screen}`;
      }
      return `${mark.description}, ${mark.placement}`;
    })
    .join(" ") + ".";
}

function referenceLines(references: PromptReference[]): string {
  if (!references.length) return "No reference image is attached. Invent nothing beyond the description.";
  return references.map((ref) => `Image ${ref.index} is ${ref.purpose}`).join(" ");
}

function finish(input: Omit<BuiltPrompt, never>): BuiltPrompt {
  return builtPromptSchema.parse(input);
}

/** Same framing for every design option. A crop change is not a design option. */
export const CANONICAL_PORTRAIT_COMPOSITION = "Head-and-shoulders portrait, centred, looking straight into the camera. A calm neutral expression. 85mm lens. Plain light grey background. Soft even light from the front. Eye level. The whole head is inside the frame.";

/** Same frame as the canonical portrait, but head, gaze and face follow the requested expression. */
export const EXPRESSION_PORTRAIT_COMPOSITION = "Head-and-shoulders portrait, centred. 85mm lens. Plain light grey background. Soft even light from the front. Eye level. The whole head is inside the frame. Head angle, gaze and face follow the expression above, not a neutral pose.";

/**
 * Design axes the character record does not fix.
 * Hair length, wave, colour, face shape, eyes, skin, age, build, and the mole stay fixed.
 */
export const DESIGN_OPTIONS = [
  {
    id: "off-centre-part",
    label: "Off-centre natural part",
    variation: "Unspecified design only: the part sits slightly off her own right. Brows are soft and unstyled. Nose and lips are a natural adult shape with no makeup and no jewellery.",
  },
  {
    id: "waves-tucked-own-right",
    label: "Hair tucked on her own right",
    variation: "Unspecified design only: the hair is tucked behind her own right ear so the other cheek stays visible. Brows are a little fuller but still natural. No makeup and no jewellery.",
  },
  {
    id: "looser-wave-ends",
    label: "Fuller hair ends",
    variation: "Unspecified design only: the ends sit a little fuller and the part is centred. Brows are finer and natural. No makeup and no jewellery.",
  },
] as const;

/** Option text keeps the character card's hairstyle. It does not copy another character's hair. */
export function designOptionsFor(character: { hair: string; presentation: string }): Array<{ id: string; label: string; variation: string }> {
  const hair = character.hair.trim();
  const { possessive } = ownWords(character);
  const short = /\bshort\b/i.test(hair);
  const options = short
    ? [
        { id: "off-centre-part", label: `Part off ${possessive} own right`, variation: `Unspecified design only: the part sits slightly off ${possessive} own right. Brows are soft and unstyled. Nose and lips are a natural adult shape with no makeup and no jewellery.` },
        { id: "waves-tucked-own-right", label: "Fuller natural brows", variation: "Unspecified design only: the short hair stays short and is not tucked or lengthened. Brows are a little fuller but still natural. No makeup and no jewellery." },
        { id: "looser-wave-ends", label: "Centred part", variation: "Unspecified design only: the part is centred and the hair stays short. Brows are finer and natural. No makeup and no jewellery." },
      ]
    : [
        { id: "off-centre-part", label: "Off-centre natural part", variation: `Unspecified design only: the part sits slightly off ${possessive} own right. Brows are soft and unstyled. Nose and lips are a natural adult shape with no makeup and no jewellery.` },
        { id: "waves-tucked-own-right", label: `Hair tucked on ${possessive} own right`, variation: `Unspecified design only: the hair is tucked behind ${possessive} own right ear so the other cheek stays visible. Brows are a little fuller but still natural. No makeup and no jewellery.` },
        { id: "looser-wave-ends", label: "Fuller hair ends", variation: "Unspecified design only: the ends sit a little fuller and the part is centred. Brows are finer and natural. No makeup and no jewellery." },
      ];
  return options.map((option) => ({
    ...option,
    variation: `${option.variation} Keep this hairstyle unchanged: ${hair}.`,
  }));
}

export function designOption(concept: number): (typeof DESIGN_OPTIONS)[number] {
  const option = DESIGN_OPTIONS[concept - 1];
  if (!option) throw new Error(`Design option ${concept} does not exist. There are ${DESIGN_OPTIONS.length} interpretations, and a camera crop is not one of them.`);
  return option;
}

/**
 * The "your photos" way in (How Our AI Makes a Movie, step 3): the user's photos of the real person become the
 * canonical design portrait. The person is copied exactly; only framing, background and light are standardised.
 */
export function buildCharacterFromUploadPrompt(project: ProjectFixture, character: Character, imageSize: ImageSize, references: PromptReference[]): BuiltPrompt {
  const text = [
    referenceLines(references),
    `These are photos of the real person who plays ${character.name}. Make the canonical design portrait of exactly this person: the same face shape, eyes, nose, mouth, eyebrows, skin tone, skin texture, hairline and hair as in the photos. Do not beautify, slim, de-age or age the face, and do not blend in anyone else.`,
    CANONICAL_PORTRAIT_COMPOSITION,
    "Only the framing, the plain background and the light are new. Remove any other people, text, logos, filters and props from the photos.",
    marksFacingCamera(character),
    "One person. No text and no watermark.",
    styleLine(project),
  ].filter(Boolean).join(" ");
  return finish({
    recipeId: "character_from_upload",
    recipeVersion: RECIPE_VERSION,
    text,
    aspectRatio: "3:4",
    imageSize,
    references,
    mustChange: ["Framing, background and light become the canonical studio portrait."],
    mustRemain: ["The uploaded person's face, skin, hair and marks."],
    qcItems: [...TECHNICAL, { item: "identity_matches_upload", mustPass: true, kind: "identity" }],
  });
}

export function buildCharacterFacePrompt(project: ProjectFixture, character: Character, imageSize: ImageSize, concept = 1): BuiltPrompt {
  const option = designOptionsFor(character)[concept - 1] ?? designOption(concept);
  const { subject } = ownWords(character);
  const presentationLine = /\b(man|boy|male)\b/i.test(character.presentation)
    ? `${subject} is male.`
    : /\b(woman|girl|female)\b/i.test(character.presentation)
      ? `${subject} is female.`
      : "";
  const hairGuard = /\bshort\b/i.test(character.hair)
    ? `Keep ${character.hair}. Do not lengthen the cut or add long hair. Do not tuck hair behind the ear.`
    : "";
  const text = [
    `A portrait photograph of ${character.name}, a ${character.build} ${character.ageYears}-year-old ${character.presentation}.`,
    presentationLine,
    hairGuard,
    `${character.faceShape} face, ${character.eyes}, ${character.skinTone} skin, ${character.hair}.`,
    marksFacingCamera(character),
    character.appearance,
    CANONICAL_PORTRAIT_COMPOSITION,
    option.variation,
    "Plain studio clothes only. Do not use a story costume. No scene.",
    `${character.name} is alone. No text, no logo, no watermark, no extra person. Do not change age, skin tone, face shape, eyes, the recorded hairstyle, build, or the own-side mark.`,
    styleLine(project),
  ].filter(Boolean).join(" ");
  return finish({
    recipeId: "character_face",
    recipeVersion: RECIPE_VERSION,
    text,
    aspectRatio: "3:4",
    imageSize,
    references: [],
    mustChange: [`Design option ${option.id}: ${option.label}.`],
    mustRemain: ["Age, skin tone, hair, face shape, and the character's own-side marks."],
    qcItems: [
      ...TECHNICAL,
      { item: "single_person", mustPass: true, kind: "identity" },
      { item: "age_appearance", mustPass: true, kind: "identity" },
      { item: "identity_features", mustPass: true, kind: "identity" },
      { item: "mark_side", mustPass: true, kind: "identity" },
    ],
  });
}

export function buildCharacterFullBodyPrompt(project: ProjectFixture, character: Character, imageSize: ImageSize, references: PromptReference[]): BuiltPrompt {
  const text = [
    referenceLines(references),
    `Show ${character.name} full length, head to feet, standing, facing the camera, arms slightly away from the body.`,
    `Keep the same ${character.ageYears}-year-old ${character.presentation}: ${character.skinTone} skin, ${character.hair}, ${character.faceShape} face, ${character.eyes}, ${character.build} build.`,
    marksFacingCamera(character),
    "Plain everyday clothes only if no costume reference is attached. Plain light grey background. Even studio light. Sharp from head to feet.",
    "One person only. No text and no watermark.",
    styleLine(project),
  ].join(" ");
  return finish({
    recipeId: "character_full_body",
    recipeVersion: RECIPE_VERSION,
    text,
    aspectRatio: "3:4",
    imageSize,
    references,
    mustChange: ["Reveal the full body and proportions."],
    mustRemain: ["Face, hair, skin tone, age, build, and identifying marks."],
    qcItems: [
      ...TECHNICAL,
      { item: "identity_features", mustPass: true, kind: "identity" },
      { item: "full_body_in_frame", mustPass: true, kind: "composition" },
    ],
  });
}

function viewDirection(character: Character, view: string): string {
  const mark = character.marks.find((item) => item.ownSide === "left" || item.ownSide === "right");
  const ownSide = mark ? `own-${mark.ownSide}` : "recorded";
  const placement = mark?.placement ?? "mark";
  const screenSide = mark?.ownSide === "left" ? "screen-right" : mark?.ownSide === "right" ? "screen-left" : "the screen side on the character card";
  const { subject, possessive } = ownWords(character);
  if (view === "front") return `Front view. ${subject} faces the camera in the same head-and-shoulders framing as Image 1. The ${ownSide} ${placement} mark appears on ${screenSide}. Keep this hairstyle: ${character.hair}.`;
  if (view === "three_quarter") return `Three-quarter view. Keep the same head-and-shoulders scale as Image 1. Turn the whole head and the shoulders about forty-five degrees toward ${possessive} own right, halfway between front and profile, so the ${ownSide} ${placement}, and its mark, stay visible. The near ear is fully visible, the far eye is visibly narrower than the near eye, and the far cheek line sits close to the far eye. Eyes follow the head, not the camera. This is a turn, not a closer crop. Keep this hairstyle: ${character.hair}.`;
  if (view === "back") return `Back view. Show the back of the head and shoulders only. Keep this hairstyle: ${character.hair}. Do not invent marks on the back. No facial features.`;
  if (view === "profile") return `Profile view: a true side profile, head turned ninety degrees. ${possessive === "his" ? "His" : "Her"} ${ownSide} ${placement} is toward the camera so the recorded mark stays visible. The nose, lips and chin form the outline of the face against the background; only one eye is visible and the far eye is hidden behind the nose bridge; the near ear is fully visible. Shoulders turn with the head. Not a three-quarter view. Same head-and-shoulders scale as Image 1. Keep this hairstyle: ${character.hair}.`;
  if (view === "profile_left") return `True left profile (character's own left side toward camera). One eye visible; far eye hidden by nose/cheek. Perpendicular head orientation, not three-quarter. Keep this hairstyle: ${character.hair}.`;
  if (view === "profile_right") return `True right profile (character's own right side toward camera). One eye visible; far eye hidden. Perpendicular head orientation, not three-quarter. Keep this hairstyle: ${character.hair}.`;
  return `${view} view of the same person. Keep this hairstyle: ${character.hair}.`;
}

export function buildReferenceSheetPrompt(
  project: ProjectFixture,
  character: Character,
  imageSize: ImageSize,
  references: PromptReference[],
  views: string[],
): BuiltPrompt {
  const view = views[0] ?? "front";
  const direction = viewDirection(character, view);
  const text = [
    referenceLines(references),
    `Make one separate reference image, not a collage, of the same person as Image 1. ${direction}`,
    `Preserve ${character.name}'s face shape, ${character.eyes}, ${character.hair}, ${character.skinTone} skin, ${character.build} build, and age of ${character.ageYears}.`,
    marksFacingCamera(character),
    "When the face is visible, keep own-left marks on screen-right and own-right marks on screen-left.",
    "Plain light grey background. Even studio light. No scene, no costume, no expression change, no text, no watermark.",
    styleLine(project),
  ].join(" ");
  return finish({
    recipeId: "character_reference_sheet",
    recipeVersion: RECIPE_VERSION,
    text,
    aspectRatio: "3:4",
    imageSize,
    references,
    mustChange: [`Add the ${view.replaceAll("_", " ")} view of the same person.`],
    mustRemain: ["Identity from Image 1, including mark side when the face is visible."],
    qcItems: [
      ...TECHNICAL,
      { item: "views_present", mustPass: true, kind: "composition" },
      { item: "identity_matches_reference", mustPass: true, kind: "identity" },
      { item: "mark_side", mustPass: true, kind: "identity" },
      { item: "no_extra_person", mustPass: true, kind: "identity" },
    ],
  });
}

export function buildCharacterRevisionPrompt(project: ProjectFixture, character: Character, imageSize: ImageSize, note: string, references: PromptReference[]): BuiltPrompt {
  const text = [
    referenceLines(references),
    `Revise Image 1 of ${character.name}. Apply only this note: ${note}`,
    `Keep the same ${character.ageYears}-year-old ${character.presentation}: ${character.faceShape} face, ${character.eyes}, ${character.skinTone} skin, ${character.hair}, ${character.build} build.`,
    marksFacingCamera(character),
    character.appearance,
    "Do not redesign the person. No text, no logo, no watermark.",
    styleLine(project),
  ].join(" ");
  return finish({
    recipeId: "character_face",
    recipeVersion: RECIPE_VERSION,
    text,
    aspectRatio: "3:4",
    imageSize,
    references,
    mustChange: [note],
    mustRemain: ["Age, skin tone, hair, face shape, eyes, build, and the character's own-side marks."],
    qcItems: [
      ...TECHNICAL,
      { item: "identity_matches_reference", mustPass: true, kind: "identity" },
      { item: "mark_side", mustPass: true, kind: "identity" },
    ],
  });
}

export function buildExpressionSetPrompt(project: ProjectFixture, character: Character, imageSize: ImageSize, references: PromptReference[], expressions: string[]): BuiltPrompt {
  if (expressions.length !== 1) throw new Error("Each expression is a separate image. Pass one expression per request.");
  const expression = expressions[0]!;
  const text = [
    referenceLines(references),
    `Using the approved character sheet in the reference images, make one facial close-up of ${character.name} showing only this expression: ${expression}.`,
    "Change only the facial expression. Keep face shape, eyes, hair, age, skin tone, and identifying marks identical to the sheet.",
    // Audit 2026-12-22: low-intensity expressions (compassionate, reassuring, weary, guarded) came back as
    // a copy of the neutral reference. Subtle is fine; indistinguishable is not.
    /^neutral\b/i.test(expression) ? "" : "The reference shows a neutral face; this picture must not. Even a quiet expression is clearly readable at a glance: move the brows, the eyelids and the mouth as described, so anyone comparing the two pictures sees the change immediately.",
    marksFacingCamera(character),
    // Not CANONICAL_PORTRAIT_COMPOSITION: it says "looking straight into the camera. A calm neutral
    // expression", which overrode every non-neutral expression (audit 2026-12-22: compassionate,
    // resolved, reassuring, weary, watchful came back neutral).
    /^neutral\b/i.test(expression) ? CANONICAL_PORTRAIT_COMPOSITION : EXPRESSION_PORTRAIT_COMPOSITION,
    "No costume change, no text, no watermark.",
    styleLine(project),
  ].join(" ");
  return finish({
    recipeId: "expression_set",
    recipeVersion: RECIPE_VERSION,
    text,
    aspectRatio: "3:4",
    imageSize,
    references,
    mustChange: [`Show a clear ${expression} expression.`],
    mustRemain: ["The approved character sheet."],
    qcItems: expressionQcItems(expression),
  });
}

export function buildCostumePrompt(project: ProjectFixture, character: Character, costume: Costume, imageSize: ImageSize, references: PromptReference[]): BuiltPrompt {
  const accessories = costume.accessories
    .map((item) => `${item.description} on ${ownWords(character).possessive} own ${item.ownSide} side, which is ${screenSideWhenFacingCamera(item.ownSide)}`)
    .join("; ");
  const text = [
    referenceLines(references),
    `Image 1 is ${character.name}. Keep the face, hair, skin tone, age, and body proportions exactly.`,
    `Show a full-length standing view wearing ${splitCostumeGarments(costume.garments).base.join("; ")}.${isPlaceholderFact(costume.footwear) ? "" : ` Footwear: ${costume.footwear}.`}`,
    accessories ? `Accessories: ${accessories}.` : "No extra accessories.",
    "Plain light grey background. Even studio light. Sharp cloth texture. One person. No text and no watermark.",
    styleLine(project),
  ].join(" ");
  return finish({
    recipeId: "costume_design",
    recipeVersion: RECIPE_VERSION,
    text,
    aspectRatio: "3:4",
    imageSize,
    references,
    mustChange: ["Dress the approved identity in the specified costume."],
    mustRemain: ["Face, hair, skin tone, build, and mark placement."],
    qcItems: [...TECHNICAL, { item: "costume_match", mustPass: true, kind: "continuity" }, { item: "accessory_side", mustPass: true, kind: "continuity" }, { item: "identity_matches_reference", mustPass: true, kind: "identity" }],
  });
}

export function buildCostumeEditPrompt(project: ProjectFixture, change: string, imageSize: ImageSize, references: PromptReference[]): BuiltPrompt {
  const text = [
    referenceLines(references),
    `Edit Image 1. Change only this: ${change}.`,
    "Keep the same person, face, hair, body, pose, background, and every garment that is not named in the change.",
    styleLine(project),
  ].join(" ");
  return finish({
    recipeId: "costume_edit",
    recipeVersion: RECIPE_VERSION,
    text,
    aspectRatio: "3:4",
    imageSize,
    references,
    mustChange: [change],
    mustRemain: ["Identity and every unmentioned costume detail."],
    qcItems: [...TECHNICAL, { item: "requested_change_only", mustPass: true, kind: "continuity" }, { item: "identity_matches_reference", mustPass: true, kind: "identity" }],
  });
}

export function buildPropPrompt(project: ProjectFixture, prop: Prop, imageSize: ImageSize): BuiltPrompt {
  const text = [
    `A studio photograph of one ${prop.name}: ${prop.description}.`,
    meaningfulFacts([prop.material, prop.colour]).length ? `Material and colour: ${meaningfulFacts([prop.material, prop.colour]).join(", ")}.` : "",
    meaningfulFacts(prop.distinguishingDetails).length ? `Distinguishing details: ${meaningfulFacts(prop.distinguishingDetails).join("; ")}.` : "",
    ...propStoryContext(project, prop).promptLines,
    isVehicleProp(prop) ? VEHICLE_LETTERING_LINE : "",
    `Scale cue: ${prop.scaleCue}. The object is shown once, from a three-quarter angle slightly above, entirely inside the frame, on a plain light grey surface.`,
    propRequiresVisibleText(prop.description)
      ? "Soft even light, sharp focus, no duplicate object, no hands unless the scale cue requires one still hand. Show only the text or display content the description names, legibly; no other text, no watermark."
      : "Soft even light, sharp focus, no duplicate object, no hands unless the scale cue requires one still hand, no text, no watermark.",
    styleLine(project),
  ].filter(Boolean).join(" ");
  return finish({
    recipeId: "prop_design",
    recipeVersion: RECIPE_VERSION,
    text,
    aspectRatio: "1:1",
    imageSize,
    references: [],
    mustChange: ["Create the prop reference."],
    mustRemain: ["Material, colour, scale, and distinguishing details."],
    qcItems: [...TECHNICAL, { item: "single_object", mustPass: true, kind: "continuity" }, { item: "distinguishing_details", mustPass: true, kind: "continuity" }, { item: "scale_cue", mustPass: true, kind: "composition" }],
  });
}

export function buildPropSheetPrompt(project: ProjectFixture, prop: Prop, imageSize: ImageSize, references: PromptReference[]): BuiltPrompt {
  const text = [
    referenceLines(references),
    `Make a prop reference sheet of the same ${prop.name} as Image 1, with large front, side, and detail views.`,
    `Keep ${prop.distinguishingDetails.join("; ")}. Scale cue: ${prop.scaleCue}. Do not duplicate the object inside a view.`,
    "Plain light grey background. No text labels.",
    styleLine(project),
  ].join(" ");
  return finish({
    recipeId: "prop_reference_sheet",
    recipeVersion: RECIPE_VERSION,
    text,
    aspectRatio: "16:9",
    imageSize,
    references,
    mustChange: ["Show the additional views."],
    mustRemain: ["The object identity from Image 1."],
    qcItems: [...TECHNICAL, { item: "views_present", mustPass: true, kind: "composition" }, { item: "single_object", mustPass: true, kind: "continuity" }],
  });
}

export function buildLocationPrompt(project: ProjectFixture, location: Location, imageSize: ImageSize): BuiltPrompt {
  const text = [
    `A photograph of ${location.name}: ${location.description}.`,
    `Layout from the chosen camera position: ${location.layout.join(" ")}`,
    meaningfulFacts(location.architecture).length ? `Architectural details: ${meaningfulFacts(location.architecture).join(" ")}` : "",
    ...locationStoryContext(project, location).promptLines,
    "Neutral daylight for the location design, so the room's layout can be read. The room is empty: nobody is present.",
    "One single photograph from one viewpoint, filling the frame. Eye level, 24mm lens, deep focus.",
    "Do not make a sheet, grid, collage, or turnaround.",
    styleLine(project),
  ].join(" ");
  return finish({
    recipeId: "location_design",
    recipeVersion: RECIPE_VERSION,
    text,
    aspectRatio: "16:9",
    imageSize,
    references: [],
    mustChange: ["Establish the physical location."],
    mustRemain: ["Layout, furniture, windows, doors, and architecture."],
    qcItems: [...TECHNICAL, { item: "single_viewpoint", mustPass: true, kind: "composition" }, { item: "layout_match", mustPass: true, kind: "continuity" }, { item: "no_people", mustPass: true, kind: "composition" }],
  });
}

export function buildLocationSheetPrompt(project: ProjectFixture, location: Location, imageSize: ImageSize, references: PromptReference[]): BuiltPrompt {
  const text = [
    referenceLines(references),
    `Make a location reference sheet of ${location.name} with a few large views that keep the same layout: ${location.layout.join(" ")}`,
    "No people. No story lighting. No text.",
    styleLine(project),
  ].join(" ");
  return finish({
    recipeId: "location_reference_sheet",
    recipeVersion: RECIPE_VERSION,
    text,
    aspectRatio: "16:9",
    imageSize,
    references,
    mustChange: ["Add the extra architectural views."],
    mustRemain: ["The approved layout from Image 1."],
    qcItems: [...TECHNICAL, { item: "layout_match", mustPass: true, kind: "continuity" }, { item: "no_people", mustPass: true, kind: "composition" }],
  });
}

/**
 * What every window and outside doorway shows. The location design is a daylight reference, and the
 * edit model keeps its window view (bright green foliage) unless the outside is named explicitly:
 * the 2026-12-22 re-run failed SC003 (evening) and SC007 (night) three times each for this alone.
 */

export function buildSceneKeyPrompt(project: ProjectFixture, location: Location, scene: SceneKeyBrief, imageSize: ImageSize, references: PromptReference[]): BuiltPrompt {
  const text = [
    referenceLines(references),
    `Image 1 is the location design of ${location.name}. Keep the same layout, furniture, windows, doors, and architecture.`,
    `This is a scene lighting key for ${scene.code}, not a new location. Time of day: ${scene.timeOfDay}.`,
    scene.setting === "interior" && location.intExt === "INT/EXT"
      ? `This scene plays INSIDE ${location.name}: show the main room inside, not the outside of the building. Image 1 shows the building; take its architecture, materials and period from it.`
      : scene.setting === "exterior" && location.intExt === "INT/EXT"
        ? `This scene plays OUTSIDE ${location.name}: show the exterior.`
        : "",
    ...sceneStoryContext(project, scene).promptLines,
    `Key light: ${scene.lightDirection}. Practical lights: ${scene.practicalLights.join("; ")}. Colour temperature and palette: ${scene.colourTemperature}. Atmosphere: ${scene.atmosphere}.`,
    scene.weather && !/not specified|where script implies|period weather/i.test(scene.weather) ? `Weather outside: ${scene.weather}; let it show at the windows.` : "",
    "Relight completely for this scene: the daylight and colour of Image 1 are not this scene's light. Keep only its layout.",
    windowLine(scene),
    "One photograph from the same viewpoint as Image 1. Nobody is present. No text and no watermark.",
    styleLine(project),
  ].join(" ");
  return finish({
    recipeId: "scene_key",
    recipeVersion: RECIPE_VERSION,
    text,
    aspectRatio: "16:9",
    imageSize,
    references,
    mustChange: ["Apply this scene's light and colour."],
    mustRemain: ["The physical layout from the location design."],
    qcItems: [...TECHNICAL, { item: "colour_match", mustPass: true, kind: "lighting" }, { item: "layout_match", mustPass: true, kind: "continuity" }, { item: "lighting_match", mustPass: true, kind: "lighting" }, { item: "no_people", mustPass: true, kind: "composition" }],
  });
}

export function buildStoryboardPrompt(project: ProjectFixture, shot: StoryboardShot, imageSize: ImageSize, references: PromptReference[]): BuiltPrompt {
  const brief = storyboardBrief(project, shot);
  const location = project.locations.find((entry) => entry.code === shot.locationCode);
  const text = [
    // Framing goes first: with eight wide reference pictures attached, a model copies their framing unless told.
    framingGuide(shot),
    referenceLines(references),
    isCloseShot(shot.shotSize)
      ? "The attached pictures are much wider than this shot. Use them only for who each person is, what they wear, what each object looks like, and the light and colour; never for framing, camera distance or pose."
      : "Use the attached pictures for who each person is, what they wear, what each object looks like, and the place and its light; do not copy their poses or framing.",
    `One cinematic storyboard frame for shot ${shot.code} of scene ${shot.sceneCode}${location ? `, in ${location.name}` : ""}: a single photographic film still, not a sketch and not a collage.`,
    `Camera: ${shot.shotSize}, ${shot.cameraAngle}, ${shot.lens} lens${shot.camera ? `, ${shot.camera}` : ""}.`,
    `Composition: ${shot.composition} Screen position: ${shot.screenPosition}. Eyeline: ${shot.eyeline}.`,
    `The exact moment: ${shot.action}`,
    brief.peopleLine,
    brief.props.length ? `Objects that must be visible and match their pictures: ${brief.props.map((prop) => prop.name).join(", ")}.` : "",
    brief.lightLine,
    // On close shots the scene key is sent as light only; the colour must still match it (SH006_02 came out warm
    // against a cool key, 41 RGB units off).
    isCloseShot(shot.shotSize) ? "Match the overall colour and white balance of the attached scene key exactly; paper, skin and wood take that light's colour. Do not warm it up or cool it down." : "",
    ...brief.storyLines,
    shot.storyboardReason === "match_cut" && shot.matchCutWith ? `This frame is a match cut with shot ${shot.matchCutWith}: keep that shot's camera height and frame geometry.` : "",
    brief.textLine,
    "One clear instant. Do not change the shot size, lens, side of the frame, or action.",
    styleLine(project),
  ].filter(Boolean).join(" ");
  return finish({
    recipeId: "storyboard_frame",
    recipeVersion: RECIPE_VERSION,
    text,
    aspectRatio: project.filmStyle.sceneAspectRatio ?? "16:9",
    imageSize,
    references,
    mustChange: ["Depict the planned instant."],
    mustRemain: ["Approved identity, costume, props, location, and the supplied shot plan."],
    qcItems: [...TECHNICAL, { item: "composition_match", mustPass: true, kind: "composition" }, { item: "identity_matches_reference", mustPass: true, kind: "identity" }, { item: "action_moment", mustPass: true, kind: "continuity" }],
  });
}

function keyframe(recipeId: RecipeId, position: string, requirement: string, project: ProjectFixture, imageSize: ImageSize, references: PromptReference[], shot?: StoryboardShot): BuiltPrompt {
  // WP4: a keyframe takes the look's sheet, the scene key and the shot's frame description; composition
  // follows the shot's framing, lens and eyeline. Without a shot card it falls back to the requirement alone.
  const brief = shot ? storyboardBrief(project, shot) : undefined;
  const text = [
    shot ? framingGuide(shot) : "",
    referenceLines(references),
    "Use the attached pictures for who each person is, what they wear, what each object looks like, and the place and its light. A storyboard frame, if attached, sets the composition.",
    `Generate the ${position} keyframe of ${shot ? `shot ${shot.code}` : "the shot"}: one still frame a video model will start or end on. ${requirement}`,
    shot ? `Camera: ${shot.shotSize}, ${shot.cameraAngle}, ${shot.lens} lens. Screen position: ${shot.screenPosition}. Eyeline: ${shot.eyeline}.` : "",
    brief?.peopleLine ?? "",
    brief?.props.length ? `Objects that must be visible and match their pictures: ${brief.props.map((prop) => prop.name).join(", ")}.` : "",
    brief?.lightLine ?? "",
    ...(brief?.storyLines ?? []),
    brief?.textLine ?? "No text and no watermark.",
    styleLine(project),
  ].filter(Boolean).join(" ");
  return finish({
    recipeId,
    recipeVersion: RECIPE_VERSION,
    text,
    aspectRatio: project.filmStyle.sceneAspectRatio ?? "16:9",
    imageSize,
    references,
    mustChange: [`Create the ${position} frame described by the video workflow.`],
    mustRemain: ["Composition and continuity from the approved references."],
    qcItems: [...TECHNICAL, { item: "composition_match", mustPass: true, kind: "composition" }, { item: "lighting_match", mustPass: true, kind: "lighting" }, { item: "identity_matches_reference", mustPass: true, kind: "identity" }],
  });
}

export function buildFirstKeyframePrompt(project: ProjectFixture, requirement: string, imageSize: ImageSize, references: PromptReference[], shot?: StoryboardShot): BuiltPrompt {
  return keyframe("keyframe_first", "opening", requirement, project, imageSize, references, shot);
}
export function buildMiddleKeyframePrompt(project: ProjectFixture, requirement: string, imageSize: ImageSize, references: PromptReference[], shot?: StoryboardShot): BuiltPrompt {
  return keyframe("keyframe_middle", "middle", requirement, project, imageSize, references, shot);
}
export function buildLastKeyframePrompt(project: ProjectFixture, requirement: string, imageSize: ImageSize, references: PromptReference[], shot?: StoryboardShot): BuiltPrompt {
  return keyframe("keyframe_last", "ending", requirement, project, imageSize, references, shot);
}
export function buildFramePatchPrompt(project: ProjectFixture, change: string, imageSize: ImageSize, references: PromptReference[]): BuiltPrompt {
  const text = [
    referenceLines(references),
    `Image 1 is the take frame to patch. Change only this: ${change}.`,
    "Keep the same composition, identity, costume, props, lighting, and camera.",
    styleLine(project),
  ].join(" ");
  return finish({
    recipeId: "frame_patch",
    recipeVersion: RECIPE_VERSION,
    text,
    aspectRatio: "16:9",
    imageSize,
    references,
    mustChange: [change],
    mustRemain: ["Everything in the take frame that the patch does not name."],
    qcItems: [...TECHNICAL, { item: "requested_change_only", mustPass: true, kind: "continuity" }, { item: "composition_match", mustPass: true, kind: "composition" }],
  });
}

export function inputsHash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
