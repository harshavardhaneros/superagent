import { z } from "zod";

export const DELIVERABLE_TYPES = [
  "character_design",
  "character_reference_sheet",
  "expression_set",
  "costume_reference",
  "costume_edit",
  "prop_reference",
  "prop_reference_sheet",
  "location_design",
  "location_reference_sheet",
  "scene_key",
  "storyboard_frame",
  "keyframe_first",
  "keyframe_middle",
  "keyframe_last",
  "frame_patch",
  /** A user-supplied photo stored with consent (the "your photos" way in). Never generated. */
  "user_upload",
] as const;

export const deliverableTypeSchema = z.enum(DELIVERABLE_TYPES);

export const RECIPE_IDS = [
  "character_face",
  "character_full_body",
  "character_reference_sheet",
  "expression_set",
  "costume_design",
  "costume_edit",
  "prop_design",
  "prop_reference_sheet",
  "location_design",
  "location_reference_sheet",
  "scene_key",
  "storyboard_frame",
  "keyframe_first",
  "keyframe_middle",
  "keyframe_last",
  "frame_patch",
  "character_from_upload",
  "user_upload",
] as const;

export const recipeIdSchema = z.enum(RECIPE_IDS);
export const aspectRatioSchema = z.enum([
  "1:1",
  "1:4",
  "1:8",
  "2:3",
  "3:2",
  "3:4",
  "4:1",
  "4:3",
  "4:5",
  "5:4",
  "8:1",
  "9:16",
  "16:9",
  "21:9",
]);
export const imageSizeSchema = z.enum(["1K", "2K", "4K", "8K"]);
/** Overall QC verdict. needs_person is a workflow state, not a verdict. */
export const qcVerdictSchema = z.enum(["pass", "fix", "fail"]);
/** Asset status as stored. Older files may still say needs_person; new QC verdicts do not. */
export const storedQcStatusSchema = z.enum(["pass", "fix", "fail", "needs_person"]);
export const qcAnswerSchema = z.enum(["pass", "fail", "not_visible", "not_applicable"]);
export type QcAnswer = z.infer<typeof qcAnswerSchema>;

export const filmStyleSchema = z.object({
  vocabulary: z.string().min(8),
  forbid: z.array(z.string()).default([]),
  palette: z.array(z.string().min(2)).optional(),
  lensSet: z.array(z.string().min(2)).optional(),
  portraitAspectRatio: aspectRatioSchema.optional(),
  sceneAspectRatio: aspectRatioSchema.optional(),
  grain: z.string().min(3).optional(),
  contrast: z.string().min(3).optional(),
  rules: z.array(z.string().min(8)).optional(),
});

export const identifyingMarkSchema = z.object({
  id: z.string().regex(/^MARK_[A-Z0-9_]+$/).optional(),
  description: z.string().min(3),
  /** The character's own side, never the screen side. */
  ownSide: z.enum(["left", "right", "center", "unspecified"]),
  placement: z.string().min(3),
  fromScene: z.string().min(3).optional(),
  /** Last scene the mark is visible in (inclusive). Unset with fromScene set: to the end of the film. */
  untilScene: z.string().min(3).optional(),
});

export const characterSchema = z.object({
  code: z.string().regex(/^[A-Z][A-Z0-9_]{1,40}$/),
  name: z.string().min(1),
  ageYears: z.number().int().positive(),
  heightCm: z.number().int().positive().optional(),
  presentation: z.string().min(2),
  skinTone: z.string().min(2),
  faceShape: z.string().min(2),
  eyes: z.string().min(2),
  hair: z.string().min(2),
  build: z.string().min(2),
  marks: z.array(identifyingMarkSchema),
  appearance: z.string().min(8),
  personality: z.array(z.string().min(2)).optional(),
  /** Marks that begin or end at a scene (an injury, a bandage). Never drawn on the design, views or expressions. */
  sceneMarks: z.array(identifyingMarkSchema).optional(),
  /** Pronouns and the portrait's first line ("a 29-year-old woman"). From the card or the voice brief. */
  gender: z.enum(["woman", "man", "girl", "boy", "teenage girl", "teenage boy"]).optional(),
  /** Worn in every look ("brass whistle on a red cord, never removed"): added to each costume picture. */
  signatureAccessories: z.array(z.object({ description: z.string().min(3), ownSide: z.enum(["left", "right", "center", "unspecified"]) })).optional(),
  /** "unseen": heard only (a radio voice). No images are made for an unseen character. */
  appears: z.enum(["on_screen", "unseen"]).optional(),
  /** A crowd (passengers, workers). No identity images: frames show them as unnamed people in their group look. */
  group: z.boolean().optional(),
  /** Harsha doc WP2: hero cards get best-of-3 designs. Unset means "on screen in 3 or more scenes and not a variant". */
  hero: z.boolean().optional(),
  /** Code of the character this one is a younger or older self of; a variant keeps the parent's fixed features. */
  variantOf: z.string().min(2).optional(),
  /** User-supplied photos of this character (the "your photos" way in). Used only with consent. */
  uploads: z.array(z.object({ path: z.string().min(3), view: z.enum(["front", "three_quarter", "profile", "back", "other"]).default("other") })).optional(),
  /** Written permission to use the uploaded face (who gave it, when). Uploads are refused without it. */
  uploadConsent: z.object({ grantedBy: z.string().min(2), grantedAt: z.string().min(8), note: z.string().optional() }).optional(),
});

export const costumeSchema = z.object({
  code: z.string().min(3),
  characterCode: z.string().min(2),
  storyDay: z.string().min(1),
  garments: z.array(z.string().min(3)).min(1),
  footwear: z.string().min(2),
  hairMakeup: z.string().min(3).optional(),
  sceneCodes: z.array(z.string().min(3)).optional(),
  continuityNotes: z.string().min(8).optional(),
  accessories: z.array(
    z.object({
      description: z.string().min(3),
      ownSide: z.enum(["left", "right", "center", "unspecified"]),
    }),
  ),
});

export const propSchema = z.object({
  code: z.string().min(3),
  name: z.string().min(2),
  description: z.string().min(8),
  material: z.string().min(2),
  colour: z.string().min(2),
  scaleCue: z.string().min(3),
  distinguishingDetails: z.array(z.string().min(3)).min(1),
  /** Later or earlier states ("red glass cracked from SC005 on"). The prop picture shows the normal state. */
  sceneStates: z.array(z.string().min(3)).optional(),
  sceneCodes: z.array(z.string().min(3)).optional(),
  continuityNotes: z.string().min(8).optional(),
  /**
   * How the prop lives in the story (written by the shot planner in shotlist.json propPlan):
   * - hand: carried or used by a person; it moves with them;
   * - set_dressing: belongs to a location and stays where it is put (a lantern on its hook, a photo on the desk);
   * - set_piece: too big to carry (a fallen tree, a train); pictured full size in its place, never as a tabletop object.
   */
  staging: z.enum(["hand", "set_dressing", "set_piece"]).optional(),
  /** Where the prop normally is, when it is not in someone's hand ("LOC_SIGNAL_CABIN: on its hook on the wall beside the door, inside"). */
  home: z.string().min(8).optional(),
});

export const locationSchema = z.object({
  code: z.string().min(3),
  name: z.string().min(2),
  description: z.string().min(8),
  layout: z.array(z.string().min(3)).min(1),
  architecture: z.array(z.string().min(3)),
  materials: z.array(z.string().min(2)).optional(),
  palette: z.array(z.string().min(2)).optional(),
  lightingCharacteristics: z.string().min(8).optional(),
  /** INT, EXT or INT/EXT from the scene heading; INT/EXT locations need the scene's own setting. */
  intExt: z.enum(["INT", "EXT", "INT/EXT"]).optional(),
  permittedVariations: z.array(z.string().min(3)).optional(),
  sceneCodes: z.array(z.string().min(3)).optional(),
  continuityNotes: z.string().min(8).optional(),
});

export const sceneKeyBriefSchema = z.object({
  code: z.string().min(3),
  purpose: z.string().min(8).optional(),
  locationCode: z.string().min(3),
  /** "INT. SIGNAL CABIN - NIGHT - INTERCUT WITH RAILWAY TRACK": shots of this scene may also be at these locations. */
  intercutLocationCodes: z.array(z.string().min(3)).optional(),
  characterCodes: z.array(z.string()).optional(),
  costumeCodes: z.array(z.string()).optional(),
  propCodes: z.array(z.string()).optional(),
  timeOfDay: z.string().min(2),
  weather: z.string().min(2).optional(),
  /** Where this scene plays: inside or outside the location (needed when the location is INT/EXT). */
  setting: z.enum(["interior", "exterior"]).optional(),
  practicalLights: z.array(z.string().min(3)).min(1),
  lightDirection: z.string().min(3),
  colourTemperature: z.string().min(3),
  atmosphere: z.string().min(3),
  continuityNotes: z.string().min(8).optional(),
});

export const expressionDefinitionSchema = z.object({
  /** Canonical ids (neutral, happy, sad, angry, fearful, surprised) or a story-driven snake_case id (e.g. "guarded"). */
  id: z.string().regex(/^[a-z][a-z0-9_]{1,40}$/),
  characterCode: z.string().min(2),
  /** Human label for a story-driven expression ("guarded, suspicious"). Present ⇒ story-driven set. */
  label: z.string().min(3).optional(),
  /** Scene codes and short script evidence that motivate this expression. */
  sceneEvidence: z.array(z.string().min(3)).optional(),
  facialMuscles: z.string().min(8),
  eyes: z.string().min(3),
  eyebrows: z.string().min(3),
  mouth: z.string().min(3),
  /** When set, any listed variant passes expression_mouth QC (e.g. closed vs open smile). */
  mouthAcceptableVariants: z.array(z.string().min(3)).optional(),
  /** Expression-specific framing expectation (defaults to close-up portrait). */
  framing: z.string().min(8).optional(),
  gazeRequired: z.boolean().optional(),
  intensity: z.enum(["low", "medium", "high"]).default("medium"),
  unchanged: z.array(z.string().min(3)).min(1),
  mustNotChange: z.array(z.string().min(3)).min(1),
});

export const storyboardShotSchema = z.object({
  code: z.string().min(3),
  sceneCode: z.string().min(3),
  needsImage: z.boolean(),
  shotSize: z.string().min(2),
  cameraAngle: z.string().min(2),
  lens: z.string().min(2),
  composition: z.string().min(8),
  eyeline: z.string().min(3),
  screenPosition: z.string().min(3),
  action: z.string().min(8),
  characterCodes: z.array(z.string()),
  costumeCodes: z.array(z.string()),
  propCodes: z.array(z.string()),
  locationCode: z.string().min(3),
  /** Why the storyboard plan draws this shot (Harsha doc WP4). Required when needsImage is true. */
  storyboardReason: z.enum(["text_in_frame", "match_cut", "exact_composition", "hero_shot"]).optional(),
  /** Exact words that must be readable in the frame (only with storyboardReason text_in_frame). */
  textInFrame: z.string().min(1).optional(),
  /** Shot code this frame must match in composition (only with storyboardReason match_cut). */
  matchCutWith: z.string().min(3).optional(),
  camera: z.string().min(3).optional(),
  durationSeconds: z.number().positive().optional(),
  dialogue: z.string().optional(),
  /** Per-character state in this shot, e.g. "ROHAN: soaked, holding the backpack in his own right hand". */
  characterStates: z.array(z.string().min(3)).optional(),
  /** Depth of field the shot wants ("the photograph sharp; Ananya behind it soft"). Judged as its own advisory row. */
  focus: z.string().min(8).optional(),
  /** Unnamed figures the action needs (a motorcycle rider, a crowd at the far end); not cast, no identity check. */
  extras: z.array(z.string().min(3)).optional(),
  /** Script lines or brief rows the shot is taken from. */
  sourceNotes: z.string().optional(),
  /** Which way the camera looks inside the set, so fixed things land on the right side ("faces the track-side windows: desk screen-left, door screen-right"). */
  cameraFacing: z.string().min(8).optional(),
  /** Where every prop of the shot is in this instant, "CODE: where" ("PROP_SIGNAL_LANTERN: hanging lit on its hook on the wall beside the door, inside the cabin"). */
  propPlacements: z.array(z.string().min(8)).optional(),
});

export const keyframeRequestSchema = z.object({
  shotCode: z.string().min(3),
  position: z.enum(["first", "middle", "last", "frame_patch"]),
  requirement: z.string().min(8),
  takeFrameAssetId: z.string().optional(),
  patchInstruction: z.string().optional(),
});

export const projectFixtureSchema = z.object({
  projectId: z.string().regex(/^[A-Z][A-Z0-9_]{2,40}$/),
  title: z.string().min(1),
  fictional: z.literal(true),
  genre: z.string().min(3).optional(),
  synopsis: z.string().min(20).optional(),
  setting: z.string().min(3).optional(),
  period: z.string().min(3).optional(),
  runtimeTargetSeconds: z.number().int().positive().optional(),
  filmStyle: filmStyleSchema,
  /** When g1_only, look-dev assets need QC pass but not per-image Studio approval before G1. */
  lookDevApprovalGate: z.enum(["per_asset", "g1_only"]).optional(),
  characters: z.array(characterSchema).min(1),
  costumes: z.array(costumeSchema),
  expressions: z.array(expressionDefinitionSchema).optional(),
  props: z.array(propSchema),
  locations: z.array(locationSchema),
  scenes: z.array(sceneKeyBriefSchema),
  /**
   * Per-picture prompt notes written by the plugin's agent after QC failures (fixtures/<ID>/prompt-notes.json).
   * target is the slot id: CODE:design, CODE:view:<view>, CODE:expr:<id>, a costume, prop, location, scene or shot code.
   * Data, not code: the agent adjusts one picture's prompt without changing the recipes.
   */
  promptNotes: z.array(z.object({
    target: z.string().min(2),
    note: z.string().min(8),
    reason: z.string().min(8),
    evidence: z.string().optional(),
    addedBy: z.string().optional(),
    at: z.string().optional(),
  })).optional(),
  /** Reference views per character; default front, three-quarter, profile, back. */
  referenceViews: z.array(z.string().min(3)).optional(),
  shots: z.array(storyboardShotSchema),
  keyframes: z.array(keyframeRequestSchema),
  /** Frozen world-handoff binding when the project is built from a production hand-off package. */
  worldHandoffBinding: z
    .object({
      handoffId: z.string().uuid(),
      bibleRev: z.number().int().positive(),
      sha256: z.string().regex(/^[a-f0-9]{64}$/),
      sourcePath: z.string().min(1),
      handedOffAt: z.string().datetime(),
      toConfirmAtG1Count: z.number().int().nonnegative(),
    })
    .optional(),
});

export const referenceRoleSchema = z.enum([
  "character_identity",
  "approved_costume",
  "location",
  "scene_key",
  "prop",
  "storyboard",
  "expression_face",
  "take_frame",
  "edit_base",
  "user_upload",
]);

export const promptReferenceSchema = z.object({
  index: z.number().int().positive(),
  assetId: z.string().min(4),
  role: referenceRoleSchema,
  purpose: z.string().min(8),
});

export const builtPromptSchema = z.object({
  recipeId: recipeIdSchema,
  recipeVersion: z.string().min(1),
  text: z.string().min(40),
  aspectRatio: aspectRatioSchema,
  imageSize: imageSizeSchema,
  references: z.array(promptReferenceSchema),
  mustChange: z.array(z.string()),
  mustRemain: z.array(z.string()),
  qcItems: z.array(
    z.object({
      item: z.string().min(3),
      mustPass: z.boolean(),
      kind: z.enum(["technical", "identity", "continuity", "composition", "lighting"]),
    }),
  ),
});

export const imageRequestSchema = z.object({
  prompt: z.string().min(1),
  aspectRatio: aspectRatioSchema,
  imageSize: imageSizeSchema,
  mimeType: z.enum(["image/png", "image/jpeg"]).default("image/png"),
  references: z.array(
    z.object({
      assetId: z.string(),
      role: referenceRoleSchema,
      purpose: z.string(),
      mimeType: z.string(),
      bytes: z.instanceof(Buffer),
    }),
  ),
});

export const providerErrorCodeSchema = z.enum([
  "not_configured",
  "auth",
  "bad_request",
  "safety_refusal",
  "rate_limit",
  "timeout",
  "no_image",
  "reference_limit",
  "provider",
  "paid_call_blocked",
]);

export const imageResponseSchema = z.object({
  modelId: z.string(),
  mimeType: z.string(),
  bytes: z.instanceof(Buffer),
  providerRequestId: z.string().optional(),
  text: z.string().optional(),
  usage: z
    .object({
      inputTokens: z.number().optional(),
      outputTokens: z.number().optional(),
      estimatedUsd: z.number().optional(),
      detail: z.unknown().optional(),
    })
    .optional(),
  referenceAssetIds: z.array(z.string()),
  providerCallId: z.string().optional(),
  /** Every image block from one provider response. One request can contain more than one image. */
  frames: z.array(z.object({ mimeType: z.string(), bytes: z.instanceof(Buffer) })).optional(),
});

export const approvalSchema = z.object({
  state: z.enum(["pending", "approved", "rejected"]),
  by: z.string().optional(),
  at: z.string().optional(),
  note: z.string().optional(),
  /** `studio` is written only by the review-page request. A direct function call stays `script`. */
  channel: z.enum(["studio", "script"]).optional(),
  /** Content hash at Studio approval time. Omitted on legacy approvals (binding not enforced). */
  approvedSha256: z.string().optional(),
  /** How Studio approved when QC did not pass unchanged. */
  decisionKind: z.enum(["qc_pass", "accepted_with_deviation"]).optional(),
  acceptedItemIds: z.array(z.string()).optional(),
  qcEvaluationId: z.string().optional(),
});

export const assetRecordSchema = z.object({
  assetId: z.string(),
  projectId: z.string(),
  deliverableType: deliverableTypeSchema,
  entityCode: z.string(),
  promptVersion: z.string(),
  recipeId: recipeIdSchema,
  modelId: z.string(),
  referenceAssetIds: z.array(z.string()),
  createdAt: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  mimeType: z.string(),
  filePath: z.string(),
  byteLength: z.number().int().nonnegative(),
  sha256: z.string(),
  inputsHash: z.string(),
  qcStatus: storedQcStatusSchema,
  workflowState: z.enum(["needs_person", "clear"]).optional(),
  revision: z.number().int().positive(),
  approval: approvalSchema,
  parentAssetId: z.string().optional(),
  providerCallId: z.string().optional(),
  reused: z.boolean().default(false),
  designOptionId: z.string().optional(),
  view: z.string().optional(),
  lineage: z.enum(["current", "stale"]).default("current"),
});

export const qcAnswerRecordSchema = z.object({
  item: z.string(),
  mustPass: z.boolean(),
  answer: qcAnswerSchema,
  evidence: z.string().min(8),
  source: z.enum(["deterministic", "visual", "vision"]),
  evaluationTool: z
    .enum(["independent_reviewer", "ffmpeg", "face_scorer", "image_measurement", "paid_vision", "pending_reviewer"])
    .optional(),
  confidence: z.number().min(0).max(1).optional(),
  repair: z.string().min(8).optional(),
});

export const qcReportSchema = z.object({
  assetId: z.string(),
  verdict: storedQcStatusSchema,
  answers: z.array(qcAnswerRecordSchema),
  reviewer: z.union([z.literal("qc-reviewer"), z.literal("image-qc-reviewer")]),
  sawGenerationPrompt: z.literal(false),
  workflowState: z.enum(["needs_person", "clear"]).optional(),
  repairHint: z.string().optional(),
  checklistVersion: z.string().optional(),
  taskType: z
    .enum([
      "character_design",
      "character_reference_view",
      "character_expression",
      "character_costume",
      "prop",
      "location",
      "scene_key",
      "storyboard_frame",
      "keyframe",
    ])
    .optional(),
  createdAt: z.string(),
});

export const agentExecutionSchema = z.object({
  executionId: z.string(),
  agent: z.string(),
  projectId: z.string(),
  startedAt: z.string(),
  finishedAt: z.string(),
  status: z.enum(["completed", "blocked", "failed"]),
  attempts: z.number().int().nonnegative(),
  assetIds: z.array(z.string()),
  selectedAssetId: z.string().optional(),
  message: z.string(),
});

export const characterDesignInputSchema = z.object({
  project: projectFixtureSchema,
  characterCode: z.string(),
  framing: z.enum(["face", "full_body"]).default("face"),
  candidateCount: z.number().int().min(1).max(3).default(1),
  maxAttempts: z.number().int().min(1).max(4).default(2),
  /** Automatic repair calls stay off unless this explicit flag is set. The ledger still has to accept any call. */
  authorizeRepair: z.boolean().optional(),
  responseLost: z.boolean().optional(),
});

export const characterRevisionInputSchema = z.object({
  project: projectFixtureSchema,
  characterCode: z.string(),
  parentAssetId: z.string(),
  note: z.string().min(8),
  /** An explicit revision request. A lost provider response must not be sent again. */
  responseLost: z.boolean().optional(),
});

export const referenceSheetInputSchema = z.object({
  project: projectFixtureSchema,
  characterCode: z.string(),
  identityAssetId: z.string(),
  views: z
    .array(z.enum(["front", "three_quarter", "back", "profile"]))
    .min(1)
    .max(4)
    .default(["front", "three_quarter", "back", "profile"]),
  maxAttempts: z.number().int().min(1).max(4).default(3),
  authorizeRepair: z.boolean().optional(),
  responseLost: z.boolean().optional(),
});

export const expressionSetInputSchema = z.object({
  project: projectFixtureSchema,
  characterCode: z.string(),
  responseLost: z.boolean().optional(),
  /** Mock or authorized repairs may continue. The default does not call the provider again. */
  authorizeRepair: z.boolean().optional(),
  maxAttempts: z.number().int().min(1).max(4).default(3),
});

export const costumeReferenceInputSchema = z.object({
  project: projectFixtureSchema,
  characterCode: z.string(),
  costumeCode: z.string(),
  responseLost: z.boolean().optional(),
});

export const propReferenceInputSchema = z.object({
  project: projectFixtureSchema,
  propCode: z.string().optional(),
  responseLost: z.boolean().optional(),
});

export const locationDesignInputSchema = z.object({
  project: projectFixtureSchema,
  locationCode: z.string().optional(),
  responseLost: z.boolean().optional(),
});

export const sceneKeyInputSchema = z.object({
  project: projectFixtureSchema,
  sceneCode: z.string().optional(),
  responseLost: z.boolean().optional(),
});

export const storyboardInputSchema = z.object({
  project: projectFixtureSchema,
  shotCode: z.string().optional(),
  responseLost: z.boolean().optional(),
});

export const keyframeInputSchema = z.object({
  project: projectFixtureSchema,
  shotCode: z.string().optional(),
  responseLost: z.boolean().optional(),
});

export type ProjectFixture = z.infer<typeof projectFixtureSchema>;
export type ExpressionDefinition = z.infer<typeof expressionDefinitionSchema>;
export type Character = z.infer<typeof characterSchema>;
export type Costume = z.infer<typeof costumeSchema>;
export type Prop = z.infer<typeof propSchema>;
export type Location = z.infer<typeof locationSchema>;
export type SceneKeyBrief = z.infer<typeof sceneKeyBriefSchema>;
export type StoryboardShot = z.infer<typeof storyboardShotSchema>;
export type BuiltPrompt = z.infer<typeof builtPromptSchema>;
export type AssetRecord = z.infer<typeof assetRecordSchema>;
export type QcReport = z.infer<typeof qcReportSchema>;
export type ImageRequest = z.infer<typeof imageRequestSchema>;
export type ImageResponse = z.infer<typeof imageResponseSchema>;
export type RecipeId = z.infer<typeof recipeIdSchema>;
export type DeliverableType = z.infer<typeof deliverableTypeSchema>;
export type AspectRatio = z.infer<typeof aspectRatioSchema>;
export type ImageSize = z.infer<typeof imageSizeSchema>;
export type QcVerdict = z.infer<typeof qcVerdictSchema>;
export type PromptReference = z.infer<typeof promptReferenceSchema>;
