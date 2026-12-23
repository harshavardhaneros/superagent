import type { DeliverableType } from "../schemas.ts";
import { EXPRESSION_QC_CHECKLIST_VERSION } from "./expression-checklist.ts";

/** Semantic QC task category (orthogonal to deliverableType where multiple types share a task). */
export type ImageQcTaskType =
  | "character_design"
  | "character_reference_view"
  | "character_expression"
  | "character_costume"
  | "prop"
  | "location"
  | "scene_key"
  | "storyboard_frame"
  | "keyframe";

import {
  CHARACTER_DESIGN_OPUS_REQC_VERSION,
  CHARACTER_DESIGN_QC_CHECKLIST_VERSION,
} from "./character-design-checklist.ts";

export const QC_CHECKLIST_PROFILE_FULL_25_OPUS_REQC = "full_25_opus_reqc";

function activeCharacterDesignChecklistVersion(): string {
  return CHARACTER_DESIGN_QC_CHECKLIST_VERSION;
}
import { REFERENCE_VIEW_QC_CHECKLIST_VERSION } from "./reference-view-semantic.ts";

export const CHECKLIST_VERSION_CHARACTER_DESIGN = CHARACTER_DESIGN_QC_CHECKLIST_VERSION;

export function resolveCharacterDesignChecklistVersion(): string {
  return activeCharacterDesignChecklistVersion();
}
export const CHECKLIST_VERSION_REFERENCE_VIEW = REFERENCE_VIEW_QC_CHECKLIST_VERSION;
export const CHECKLIST_VERSION_COSTUME = "costume_v1";
export const CHECKLIST_VERSION_PROP = "prop_v1";
export const CHECKLIST_VERSION_LOCATION = "location_v1";
export const CHECKLIST_VERSION_SCENE_KEY = "scene_key_v1";
export const CHECKLIST_VERSION_STORYBOARD = "storyboard_v1";
export const CHECKLIST_VERSION_KEYFRAME = "keyframe_v1";

export interface TaskQcMetadata {
  taskType: ImageQcTaskType;
  checklistVersion: string;
}

export function resolveTaskQcMetadata(deliverableType: DeliverableType): TaskQcMetadata {
  switch (deliverableType) {
    case "character_design":
      return { taskType: "character_design", checklistVersion: activeCharacterDesignChecklistVersion() };
    case "character_reference_sheet":
      return { taskType: "character_reference_view", checklistVersion: CHECKLIST_VERSION_REFERENCE_VIEW };
    case "expression_set":
      return { taskType: "character_expression", checklistVersion: EXPRESSION_QC_CHECKLIST_VERSION };
    case "costume_reference":
    case "costume_edit":
      return { taskType: "character_costume", checklistVersion: CHECKLIST_VERSION_COSTUME };
    case "prop_reference":
    case "prop_reference_sheet":
      return { taskType: "prop", checklistVersion: CHECKLIST_VERSION_PROP };
    case "location_design":
    case "location_reference_sheet":
      return { taskType: "location", checklistVersion: CHECKLIST_VERSION_LOCATION };
    case "scene_key":
      return { taskType: "scene_key", checklistVersion: CHECKLIST_VERSION_SCENE_KEY };
    case "storyboard_frame":
      return { taskType: "storyboard_frame", checklistVersion: CHECKLIST_VERSION_STORYBOARD };
    case "keyframe_first":
    case "keyframe_middle":
    case "keyframe_last":
    case "frame_patch":
      return { taskType: "keyframe", checklistVersion: CHECKLIST_VERSION_KEYFRAME };
    default:
      return { taskType: "character_design", checklistVersion: "generic_stills_v1" };
  }
}