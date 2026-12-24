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
    // Any project: the hand-off must agree with itself. (The old fixed counts were PRJ_1147 rev57's and are
    // now pinned only in the PRJ_1147 validator, PRJ_1147_REV57_COUNTS below.)
    const w = pkg.world;
    const code = (row: unknown) => (row as { code?: string }).code;
    const characters = new Set(w.characters.map(code));
    const locations = new Set(w.locations.map(code));
    const props = new Set(w.props.map(code));
    if (!w.characters.length) ctx.addIssue({ code: "custom", message: "No characters", path: ["world", "characters"] });
    pkg.scenes.forEach((scene, i) => {
      const row = scene as { scene_code?: string; location_code?: string; cast?: Array<{ code?: string }>; props?: unknown[] };
      if (row.location_code && !locations.has(row.location_code)) {
        ctx.addIssue({ code: "custom", message: `${row.scene_code}: unknown location ${row.location_code}`, path: ["scenes", i, "location_code"] });
      }
      for (const member of row.cast ?? []) {
        if (member.code && !characters.has(member.code)) {
          ctx.addIssue({ code: "custom", message: `${row.scene_code}: unknown cast member ${member.code}`, path: ["scenes", i, "cast"] });
        }
      }
      for (const prop of row.props ?? []) {
        const propCode = typeof prop === "string" ? prop : (prop as { code?: string }).code;
        if (propCode && !props.has(propCode)) {
          ctx.addIssue({ code: "custom", message: `${row.scene_code}: unknown prop ${propCode}`, path: ["scenes", i, "props"] });
        }
      }
    });
  });

/** Rishi's PRJ_1147 rev57 package, pinned so a changed upstream export is noticed. Not a rule for other projects. */
export const PRJ_1147_REV57_COUNTS = { characters: 8, locations: 8, props: 19, scenes: 12, continuity: 27, toConfirmAtG1: 161 } as const;

export function handoffCounts(pkg: WorldHandoff) {
  return {
    characters: pkg.world.characters.length,
    locations: pkg.world.locations.length,
    props: pkg.world.props.length,
    scenes: pkg.scenes.length,
    continuity: pkg.world.continuity.length,
    toConfirmAtG1: pkg.to_confirm_at_g1.length,
  };
}

export type WorldHandoff = z.infer<typeof worldHandoffSchema>;
export type WorldHandoffScene = z.infer<typeof worldHandoffSceneSchema>;