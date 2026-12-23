import type { AssetRecord, ProjectFixture } from "../schemas.ts";

/** Stage-specific requirements extracted from the project fixture for independent QC (no generation prompt). */
export interface WorldBibleQcContext {
  projectId: string;
  title: string;
  stage: string;
  deliverableType: AssetRecord["deliverableType"];
  entityCode: string;
  requestedDeliverable: Record<string, unknown>;
  filmStyle: Record<string, unknown>;
  character?: Record<string, unknown>;
  expression?: Record<string, unknown>;
  costume?: Record<string, unknown>;
  prop?: Record<string, unknown>;
  location?: Record<string, unknown>;
  scene?: Record<string, unknown>;
  shot?: Record<string, unknown>;
  continuity?: Record<string, unknown>;
  evaluationDimensions: string[];
  provenanceNotes: string[];
}

const CORE_DIMENSIONS = [
  "identity_maintained_where_relevant",
  "requested_content_present",
  "matches_world_bible_description",
  "no_contradiction_with_mandatory_continuity",
] as const;

export function worldBibleQcContext(input: {
  project: ProjectFixture;
  asset: AssetRecord;
  expressionId?: string;
  referenceView?: string;
  shotCode?: string;
}): WorldBibleQcContext {
  const { project, asset } = input;
  const character = project.characters.find((c) => c.code === asset.entityCode);
  const expressionId = input.expressionId ?? asset.view;
  const expression = project.expressions?.find(
    (e) => e.characterCode === asset.entityCode && e.id === expressionId,
  );
  const shot = (input.shotCode
    ? project.shots.find((s) => s.code === input.shotCode)
    : project.shots.find((s) => s.characterCodes.includes(asset.entityCode)));
  // The asset's own entity wins over anything inferred from a shot.
  const scene = project.scenes?.find((sc) => sc.code === asset.entityCode)
    ?? (shot ? project.scenes?.find((sc) => sc.code === shot.sceneCode) : undefined);
  const shotCostumeCode = shot?.costumeCodes?.find((code) =>
    project.costumes?.some((c) => c.code === code && c.characterCode === asset.entityCode),
  );
  const costume = project.costumes?.find((c) => c.code === asset.entityCode)
    ?? project.costumes?.find(
      (c) => c.characterCode === asset.entityCode && (shotCostumeCode ? c.code === shotCostumeCode : false),
    );
  const prop = project.props?.find((p) => p.code === asset.entityCode || p.code === asset.designOptionId);
  const location = project.locations?.find((l) => l.code === asset.entityCode)
    ?? project.locations?.find((l) => l.code === scene?.locationCode)
    ?? project.locations?.find((l) => l.code === shot?.locationCode);

  const requestedDeliverable: Record<string, unknown> = {
    assetId: asset.assetId,
    deliverableType: asset.deliverableType,
    entityCode: asset.entityCode,
    view: asset.view ?? input.referenceView,
    expressionId: asset.deliverableType === "expression_set" ? expressionId : undefined,
    referenceView: input.referenceView ?? (asset.deliverableType === "character_reference_sheet" ? asset.view : undefined),
    shotCode: shot?.code,
    sceneCode: scene?.code,
  };

  const provenanceNotes: string[] = [];
  if (project.fictional) provenanceNotes.push("Fictional project fixture; character cards and script facts are authoritative for QC.");
  if (project.lookDevApprovalGate === "g1_only") {
    provenanceNotes.push("lookDevApprovalGate=g1_only: QC pass does not write human G1 approval.");
  }
  if (project.worldHandoffBinding) {
    provenanceNotes.push(
      `World hand-off rev ${project.worldHandoffBinding.bibleRev} (${project.worldHandoffBinding.handoffId}); `
      + `${project.worldHandoffBinding.toConfirmAtG1Count} inferred choices require G1 confirmation — treat inferred fields as working targets, not approved facts.`,
    );
  }

  let stage = "still_asset";
  if (asset.deliverableType === "character_design") stage = "character_design";
  else if (asset.deliverableType === "character_reference_sheet") stage = "character_reference_view";
  else if (asset.deliverableType === "expression_set") stage = "character_expression";
  else if (asset.deliverableType.includes("costume")) stage = "character_costume";
  else if (asset.deliverableType.includes("prop")) stage = "prop";
  else if (asset.deliverableType.includes("location")) stage = "location";
  else if (asset.deliverableType === "scene_key") stage = "scene_key";
  else if (asset.deliverableType.includes("storyboard") || asset.deliverableType.includes("keyframe")) stage = "storyboard";

  return {
    projectId: project.projectId,
    title: project.title,
    stage,
    deliverableType: asset.deliverableType,
    entityCode: asset.entityCode,
    requestedDeliverable,
    filmStyle: {
      vocabulary: project.filmStyle.vocabulary,
      forbid: project.filmStyle.forbid,
      palette: project.filmStyle.palette,
      rules: project.filmStyle.rules,
      portraitAspectRatio: project.filmStyle.portraitAspectRatio,
      sceneAspectRatio: project.filmStyle.sceneAspectRatio,
    },
    character: character
      ? {
        code: character.code,
        name: character.name,
        ageYears: character.ageYears,
        presentation: character.presentation,
        appearance: character.appearance,
        faceShape: character.faceShape,
        eyes: character.eyes,
        hair: character.hair,
        skinTone: character.skinTone,
        build: character.build,
        marks: character.marks,
        heightCm: character.heightCm,
      }
      : undefined,
    expression: expression
      ? {
        id: expression.id,
        characterCode: expression.characterCode,
        facialMuscles: expression.facialMuscles,
        eyes: expression.eyes,
        eyebrows: expression.eyebrows,
        mouth: expression.mouth,
        unchanged: expression.unchanged,
        mustNotChange: expression.mustNotChange,
      }
      : asset.deliverableType === "expression_set"
        ? { id: expressionId, characterCode: asset.entityCode }
        : undefined,
    costume: costume
      ? {
        code: costume.code,
        characterCode: costume.characterCode,
        storyDay: costume.storyDay,
        garments: costume.garments,
        footwear: costume.footwear,
        hairMakeup: costume.hairMakeup,
        accessories: costume.accessories,
        continuityNotes: costume.continuityNotes,
      }
      : undefined,
    prop: prop
      ? {
        code: prop.code,
        name: prop.name,
        description: prop.description,
        material: prop.material,
        colour: prop.colour,
        scaleCue: prop.scaleCue,
        distinguishingDetails: prop.distinguishingDetails,
        continuityNotes: prop.continuityNotes,
      }
      : undefined,
    location: location
      ? {
        code: location.code,
        name: location.name,
        description: location.description,
        layout: location.layout,
        architecture: location.architecture,
        materials: location.materials,
        palette: location.palette,
        lightingCharacteristics: location.lightingCharacteristics,
      }
      : undefined,
    scene: scene
      ? {
        code: scene.code,
        title: scene.title,
        locationCode: scene.locationCode,
        timeOfDay: scene.timeOfDay,
        weather: scene.weather,
        brief: scene.brief,
      }
      : undefined,
    shot: shot
      ? {
        code: shot.code,
        sceneCode: shot.sceneCode,
        characterCodes: shot.characterCodes,
        costumeCodes: shot.costumeCodes,
        locationCode: shot.locationCode,
        action: shot.action,
      }
      : undefined,
    continuity: scene && shot
      ? {
        sceneCode: scene.code,
        assignedLooks: shot.costumeCodes ?? [],
        locationCode: shot.locationCode,
        timeOfDay: scene.timeOfDay,
        weather: scene.weather,
      }
      : undefined,
    evaluationDimensions: [...CORE_DIMENSIONS],
    provenanceNotes,
  };
}