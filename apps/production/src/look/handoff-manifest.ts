import type { ProjectFixture } from "../schemas.ts";
import type { WorldHandoff } from "../../../../packages/contracts/src/world-handoff.ts";
import { requiredExpressions } from "./brief.ts";

export interface ImageDeliverableRow {
  deliverableId: string;
  stage: "A_design" | "B_reference_view" | "B_expression" | "C_costume" | "D_prop" | "E_location" | "F_scene_key";
  sourcePath: string;
  entityCode: string;
  lookOrViewOrScene: string;
  requiredVisual: string;
  referenceDependencies: string[];
  qcCategory: string;
  downstreamDependencies: string[];
  era?: string;
  provenanceNote?: string;
}

export function referenceViewsForHandoffProject(projectId: string): readonly string[] {
  if (projectId === "THE_BLUE_HOUR") {
    return ["front", "three_quarter", "profile_left", "profile_right", "back"];
  }
  return ["front", "three_quarter", "back", "profile"];
}

export function buildImageDeliverableManifest(
  handoff: WorldHandoff,
  project: ProjectFixture,
  sourcePath: string,
): ImageDeliverableRow[] {
  const rows: ImageDeliverableRow[] = [];
  const views = referenceViewsForHandoffProject(project.projectId);
  const onScreen = (handoff.world.characters as Record<string, unknown>[]).filter((c) => c.appears === "on_screen");

  for (const char of onScreen) {
    const code = String(char.code);
    const variant = char.variant_of ? `variant_of:${char.variant_of}` : "canonical_identity";
    rows.push({
      deliverableId: `${project.projectId}_DESIGN_${code}`,
      stage: "A_design",
      sourcePath,
      entityCode: code,
      lookOrViewOrScene: "character_design",
      requiredVisual: `Identity for ${code} (${variant}); age ${char.age_years}; do not mix eras.`,
      referenceDependencies: [],
      qcCategory: "character_design",
      downstreamDependencies: views.map((v) => `${project.projectId}_REF_${code}_${v}`),
      provenanceNote: "World hand-off character features; inferred fields flagged in to_confirm_at_g1.",
    });
  }

  for (const char of onScreen) {
    const code = String(char.code);
    for (const view of views) {
      rows.push({
        deliverableId: `${project.projectId}_REF_${code}_${view}`,
        stage: "B_reference_view",
        sourcePath,
        entityCode: code,
        lookOrViewOrScene: view,
        requiredVisual: `True ${view} reference for ${code}; identity from approved design.`,
        referenceDependencies: [`${project.projectId}_DESIGN_${code}`],
        qcCategory: "character_reference_sheet",
        downstreamDependencies: (project.costumes.filter((c) => c.characterCode === code).map((c) => `${project.projectId}_COSTUME_${c.code}`)),
      });
    }
  }

  for (const char of onScreen) {
    const code = String(char.code);
    const character = project.characters.find((c) => c.code === code);
    if (!character) continue;
    for (const expression of requiredExpressions(project, character)) {
      rows.push({
        deliverableId: `${project.projectId}_EXPR_${code}_${expression.id}`,
        stage: "B_expression",
        sourcePath,
        entityCode: code,
        lookOrViewOrScene: expression.id,
        requiredVisual: expression.evidence,
        referenceDependencies: views.map((v) => `${project.projectId}_REF_${code}_${v}`),
        qcCategory: "expression_set",
        downstreamDependencies: project.costumes
          .filter((c) => c.characterCode === code)
          .map((c) => `${project.projectId}_COSTUME_${c.code}`),
        provenanceNote: "Script- and keyframe-inferred expression; requires approved reference sheet as image reference.",
      });
    }
  }

  for (const costume of project.costumes) {
    const char = onScreen.find((c) => String(c.code) === costume.characterCode);
    const look = (char?.looks as Record<string, unknown>[] | undefined)?.find((l) => String(l.look_code) === costume.code);
    rows.push({
      deliverableId: `${project.projectId}_COSTUME_${costume.code}`,
      stage: "C_costume",
      sourcePath,
      entityCode: costume.characterCode,
      lookOrViewOrScene: costume.code,
      requiredVisual: costume.garments.join("; "),
      referenceDependencies: views.map((v) => `${project.projectId}_REF_${costume.characterCode}_${v}`),
      qcCategory: "costume_reference",
      downstreamDependencies: handoff.scenes
        .filter((s) => s.cast.some((c) => c.look_code === costume.code))
        .map((s) => `${project.projectId}_SCENE_${s.scene_code}`),
      era: look ? String(look.era) : undefined,
      provenanceNote: "Costume from character look; respect era (no present look on flashback scenes).",
    });
  }

  for (const prop of project.props) {
    rows.push({
      deliverableId: `${project.projectId}_PROP_${prop.code}`,
      stage: "D_prop",
      sourcePath,
      entityCode: prop.code,
      lookOrViewOrScene: prop.name,
      requiredVisual: prop.description,
      referenceDependencies: [],
      qcCategory: "prop_reference",
      downstreamDependencies: handoff.scenes.filter((s) => s.props.includes(prop.code)).map((s) => `${project.projectId}_SCENE_${s.scene_code}`),
    });
  }

  for (const loc of project.locations) {
    rows.push({
      deliverableId: `${project.projectId}_LOCATION_${loc.code}`,
      stage: "E_location",
      sourcePath,
      entityCode: loc.code,
      lookOrViewOrScene: loc.name,
      requiredVisual: `${loc.description}; layout: ${loc.layout.slice(0, 2).join("; ")}`,
      referenceDependencies: [],
      qcCategory: "location_design",
      downstreamDependencies: handoff.scenes.filter((s) => s.location_code === loc.code).map((s) => `${project.projectId}_SCENE_${s.scene_code}`),
    });
  }

  for (const scene of handoff.scenes) {
    const cast = scene.cast.filter((c) => c.on_screen && c.look_code).map((c) => `${c.code}/${c.look_code}`).join(", ");
    rows.push({
      deliverableId: `${project.projectId}_SCENE_${scene.scene_code}`,
      stage: "F_scene_key",
      sourcePath,
      entityCode: scene.scene_code,
      lookOrViewOrScene: `${scene.era} ${scene.time_of_day}`,
      requiredVisual: `Cast: ${cast}; location ${scene.location_code}; props: ${scene.props.join(", ")}`,
      referenceDependencies: [
        ...scene.cast.filter((c) => c.look_code).flatMap((c) => views.map((v) => `${project.projectId}_REF_${c.code}_${v}`)),
        ...scene.cast.filter((c) => c.look_code).map((c) => `${project.projectId}_COSTUME_${c.look_code}`),
        `${project.projectId}_LOCATION_${scene.location_code}`,
        ...scene.props.map((p) => `${project.projectId}_PROP_${p}`),
      ],
      qcCategory: "scene_key",
      downstreamDependencies: [],
      era: scene.era,
    });
  }

  return rows;
}

export function manifestSummary(rows: ImageDeliverableRow[]): Record<string, number> {
  const summary: Record<string, number> = {};
  for (const row of rows) {
    summary[row.stage] = (summary[row.stage] ?? 0) + 1;
  }
  return summary;
}