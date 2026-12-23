import { z } from "zod";

/** Provenance on a bible field (world-handoff-v1). */
export const bibleFieldSourceSchema = z.enum(["script", "writer", "inferred", "decided", "delegated", "open"]);

export const bibleSourcedStringSchema = z
  .object({
    value: z.string(),
    source: bibleFieldSourceSchema,
  })
  .passthrough();

export const worldHandoffSceneSchema = z
  .object({
    scene_code: z.string().regex(/^SC\d{3}$/),
    era: z.string().min(1),
    time_of_day: z.string().min(1),
    location_code: z.string().min(3),
    cast: z.array(
      z.object({
        code: z.string().min(1),
        on_screen: z.boolean(),
        look_code: z.string().nullable(),
      }),
    ),
    props: z.array(z.string().min(1)),
  })
  .passthrough();

export const worldHandoffG1ConfirmSchema = z.object({
  at: z.string().min(1),
  message: z.string().min(1),
});

export const worldHandoffSchema = z
  .object({
    version: z.literal("world-handoff-v1"),
    handoff_id: z.string().uuid(),
    project: z.string().min(3),
    bible_id: z.string().uuid(),
    breakdown_id: z.string().uuid(),
    bible_rev: z.number().int().positive(),
    handed_off_at: z.string().datetime(),
    by: z.string().min(3),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    world: z
      .object({
        version: z.literal("world-v1"),
        project: z.string().min(3),
        breakdown_id: z.string().uuid(),
        characters: z.array(z.record(z.string(), z.unknown())).min(1),
        locations: z.array(z.record(z.string(), z.unknown())).min(1),
        props: z.array(z.record(z.string(), z.unknown())).min(1),
        continuity: z.array(z.record(z.string(), z.unknown())),
        style: z.record(z.string(), z.unknown()),
        eras: z.array(z.record(z.string(), z.unknown())).optional(),
        writer_answers: z.array(z.record(z.string(), z.unknown())).optional(),
        settled: z.unknown().optional(),
      })
      .passthrough(),
    scenes: z.array(worldHandoffSceneSchema).min(1),
    to_confirm_at_g1: z.array(worldHandoffG1ConfirmSchema),
  })
  .superRefine((pkg, ctx) => {
    const w = pkg.world;
    if (w.characters.length !== 8) {
      ctx.addIssue({ code: "custom", message: `Expected 8 characters, got ${w.characters.length}`, path: ["world", "characters"] });
    }
    if (w.locations.length !== 8) {
      ctx.addIssue({ code: "custom", message: `Expected 8 locations, got ${w.locations.length}`, path: ["world", "locations"] });
    }
    if (w.props.length !== 19) {
      ctx.addIssue({ code: "custom", message: `Expected 19 props, got ${w.props.length}`, path: ["world", "props"] });
    }
    if (pkg.scenes.length !== 12) {
      ctx.addIssue({ code: "custom", message: `Expected 12 scene keys, got ${pkg.scenes.length}`, path: ["scenes"] });
    }
    if (w.continuity.length !== 27) {
      ctx.addIssue({ code: "custom", message: `Expected 27 continuity rows, got ${w.continuity.length}`, path: ["world", "continuity"] });
    }
    if (pkg.to_confirm_at_g1.length !== 161) {
      ctx.addIssue({
        code: "custom",
        message: `Expected 161 G1 confirmations, got ${pkg.to_confirm_at_g1.length}`,
        path: ["to_confirm_at_g1"],
      });
    }
    const eraFlash = (w.eras ?? []).filter((e) => (e as { kind?: string }).kind === "flashback");
    if (eraFlash.length < 1) {
      ctx.addIssue({ code: "custom", message: "Expected at least one flashback era", path: ["world", "eras"] });
    }
  });

export type WorldHandoff = z.infer<typeof worldHandoffSchema>;
export type WorldHandoffScene = z.infer<typeof worldHandoffSceneSchema>;