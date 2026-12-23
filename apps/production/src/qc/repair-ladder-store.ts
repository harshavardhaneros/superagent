import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { QcVerdict } from "../schemas.ts";
import type { RepairLadderPhase } from "./repair-policy.ts";
import type { RepairAction } from "./repair.ts";

export interface RepairLadderEntry {
  attemptNo: number;
  assetId: string;
  sha256: string;
  repairAction: RepairAction | "initial" | "unsupported_patch";
  qcVerdict: QcVerdict;
  failedItemIds: string[];
  failedEvidence: Array<{ item: string; evidence: string }>;
  providerCallId?: string;
  visionProviderCallId?: string;
  at: string;
}

export type RepairDeliverableType =
  | "character_reference_sheet"
  | "expression_set"
  | "character_design"
  | "costume_reference"
  | "prop_reference"
  | "location_design"
  | "scene_key"
  | "storyboard_frame"
  | "keyframe_first"
  | "keyframe_middle"
  | "keyframe_last"
  | "frame_patch";

export interface RepairLadderRecord {
  projectId: string;
  characterCode: string;
  view: string;
  slotKey: string;
  deliverableType: RepairDeliverableType;
  maxAttempts: number;
  patchSupported: boolean;
  patchUnsupportedReason?: string;
  phase: RepairLadderPhase;
  completedAttempts: number;
  inFlight: boolean;
  entries: RepairLadderEntry[];
  updatedAt: string;
}

export function repairSlotKey(characterCode: string, view: string, deliverableType?: RepairDeliverableType): string {
  return deliverableType ? `${deliverableType}:${characterCode}:${view}` : `${characterCode}:${view}`;
}

export function repairSlotKeyForAsset(asset: { entityCode?: string | null; view?: string | null; deliverableType: RepairDeliverableType }): string | null {
  if (!asset.entityCode || !asset.view) return null;
  return repairSlotKey(asset.entityCode, asset.view, asset.deliverableType);
}

export function repairLadderPath(projectDir: string, slotKey: string): string {
  return join(projectDir, "repair-ladders", `${slotKey.replace(/:/g, "_")}.json`);
}

export function readRepairLadder(projectDir: string, slotKey: string): RepairLadderRecord | null {
  const path = repairLadderPath(projectDir, slotKey);
  if (!existsSync(path)) return null;
  const parsed = JSON.parse(readFileSync(path, "utf8")) as RepairLadderRecord;
  if (parsed.slotKey !== slotKey) return null;
  return parsed;
}

export function writeRepairLadder(projectDir: string, record: RepairLadderRecord): RepairLadderRecord {
  const dir = join(projectDir, "repair-ladders");
  mkdirSync(dir, { recursive: true });
  const next = { ...record, updatedAt: new Date().toISOString() };
  writeFileSync(repairLadderPath(projectDir, record.slotKey), JSON.stringify(next, null, 2));
  return next;
}

export function initRepairLadder(input: {
  projectId: string;
  projectDir: string;
  characterCode: string;
  view: string;
  deliverableType?: RepairDeliverableType;
  maxAttempts: number;
  patchSupported: boolean;
  patchUnsupportedReason?: string;
}): RepairLadderRecord {
  const deliverableType = input.deliverableType ?? "character_reference_sheet";
  const slotKey = repairSlotKey(input.characterCode, input.view, deliverableType);
  const existing = readRepairLadder(input.projectDir, slotKey);
  if (existing) return existing;
  return writeRepairLadder(input.projectDir, {
    projectId: input.projectId,
    characterCode: input.characterCode,
    view: input.view,
    slotKey,
    deliverableType,
    maxAttempts: input.maxAttempts,
    patchSupported: input.patchSupported,
    patchUnsupportedReason: input.patchUnsupportedReason,
    phase: "generated",
    completedAttempts: 0,
    inFlight: false,
    entries: [],
    updatedAt: new Date().toISOString(),
  });
}