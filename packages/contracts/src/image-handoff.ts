import { z } from "zod";

/**
 * Asset reference: how any module points at a file (assignment C.2, owned by Rishi). Local runs have
 * no bucket yet: `gcs_path` is the path the file will take in the Asset Manager, and `local_path` is
 * the working copy inside the hand-off folder. Never a raw link (assignment D.5).
 */
export const assetReferenceSchema = z.object({
  asset_id: z.string().uuid(),
  code: z.string().regex(/^[A-Z0-9_]+$/),
  kind: z.enum(["image", "video", "audio", "text"]),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  bytes: z.number().int().positive(),
  gcs_path: z.string().regex(/^super-agent\/[^/]+\/[^/]+\/[^/]+\/[0-9a-f-]{36}\.(png|jpg|webp)$/),
  local_file_id: z.string().uuid().optional(),
  signed_url: z.string().url().optional(),
  signed_url_expires_at: z.string().datetime().optional(),
  /** Working copy, relative to the hand-off folder (local runs only). */
  local_path: z.string().min(3).optional(),
});
export type AssetReference = z.infer<typeof assetReferenceSchema>;

/** The QC verdict shape every module uses (assignment C.2), summarised to what video needs. */
export const handoffQcSchema = z.object({
  level: z.literal("frame"),
  target_id: z.string().min(3),
  verdict: z.enum(["pass", "fix", "fail"]),
  reviewer: z.string().min(3),
  must_pass_items: z.number().int().nonnegative(),
  must_pass_failed: z.number().int().nonnegative(),
});

export const imageHandoffSlotKindSchema = z.enum([
  "character_design",
  "reference_view",
  "expression",
  "costume",
  "prop",
  "location",
  "scene_key",
  "storyboard_frame",
]);

export const imageHandoffItemSchema = z.object({
  slot: z.string().min(3),
  kind: imageHandoffSlotKindSchema,
  entity_code: z.string().min(2),
  character_code: z.string().min(2).optional(),
  view: z.string().min(2).optional(),
  label: z.string().min(1),
  /** Scenes this picture is a reference for. */
  scenes: z.array(z.string().regex(/^SC\d{3}$/)),
  asset: assetReferenceSchema,
  qc: handoffQcSchema,
  attempts: z.number().int().positive(),
  /** Scene keys only: the colour target for grading (assignment WP3). */
  colour_target: z.object({
    lab: z.object({ L: z.number(), a: z.number(), b: z.number() }),
    colour_temperature: z.enum(["warm", "cool", "mixed"]),
    mean_rgb: z.tuple([z.number(), z.number(), z.number()]),
  }).optional(),
});

/** Per-scene reference pack: what every video unit of that scene is built from. */
export const sceneReferencePackSchema = z.object({
  scene_code: z.string().regex(/^SC\d{3}$/),
  scene_key: z.string().min(3).nullable(),
  location: z.string().min(3).nullable(),
  cast: z.array(z.object({
    character_code: z.string().min(2),
    look_code: z.string().min(2).nullable(),
    sheet: z.array(z.string().min(3)),
    costume: z.string().min(3).nullable(),
  })),
  props: z.array(z.string().min(3)),
  /** Accepted storyboard frames of this scene's marked shots (step 7); composition targets, not identity references. */
  storyboard_frames: z.array(z.string().min(3)).optional(),
  /** Slots this scene needs that have no accepted picture yet. */
  missing: z.array(z.string().min(3)),
});

export const imageHandoffSchema = z.object({
  version: z.literal("image-handoff-v1"),
  handoff_id: z.string().uuid(),
  project: z.string().min(3),
  from_module: z.literal("image-generation"),
  to_module: z.literal("video-generation"),
  created_at: z.string().datetime(),
  /** G1 (Look & Voice lock) must be approved by a person in Studio before video uses these. */
  gate: z.object({ name: z.literal("G1"), state: z.enum(["pending", "approved"]) }),
  models: z.object({ generation: z.string().min(3), qc: z.string().min(3) }),
  items: z.array(imageHandoffItemSchema),
  scenes: z.array(sceneReferencePackSchema),
  open_items: z.array(z.object({ slot: z.string().min(3), kind: imageHandoffSlotKindSchema, reason: z.string().min(3) })),
  spend_usd: z.object({ generation: z.number().nonnegative(), qc: z.number().nonnegative() }),
});
export type ImageHandoff = z.infer<typeof imageHandoffSchema>;
