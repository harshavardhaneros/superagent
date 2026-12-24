/**
 * Which image is the current deliverable for each slot of a look-development run.
 *
 * One rule, shared by the review dashboard and the hand-off to video (Charith), so the two can
 * never disagree: inside a slot, ignore attempts listed as discarded or superseded, then take the
 * newest current (not stale) attempt that passed QC; if none passed, the slot is open and shows its newest attempt.
 */
import { imagedCharacters } from "../look/cast.ts";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { AssetRecord, ProjectFixture } from "../schemas.ts";

export type SlotKind = "character_design" | "reference_view" | "expression" | "costume" | "prop" | "location" | "scene_key" | "storyboard_frame";

export type DeliverableSlot = {
  slot: string;
  kind: SlotKind;
  entityCode: string;
  /** Character code for character slots (design, views, expressions, costumes). */
  characterCode?: string;
  view?: string;
  label: string;
  /** Attempts in this slot, oldest first, hidden ones removed. */
  attempts: AssetRecord[];
  /** Newest QC-passed attempt; undefined when the slot is open. */
  accepted?: AssetRecord;
};

function readIds(path: string): string[] {
  if (!existsSync(path)) return [];
  return (JSON.parse(readFileSync(path, "utf8")) as { assetIds?: string[] }).assetIds ?? [];
}

/** Attempts that must not be shown or handed off: discarded runs and attempts from a superseded brief. */
export function hiddenAttempts(projectDir: string): { discarded: Set<string>; superseded: Set<string>; all: Set<string> } {
  const discarded = new Set(readIds(join(projectDir, "discarded-attempts.json")));
  const superseded = new Set(readIds(join(projectDir, "superseded-attempts.json")));
  return { discarded, superseded, all: new Set([...discarded, ...superseded]) };
}

export function currentDeliverableSlots(project: ProjectFixture, assets: AssetRecord[], projectDir: string): DeliverableSlot[] {
  const hidden = hiddenAttempts(projectDir).all;
  const visible = assets.filter((asset) => !hidden.has(asset.assetId));
  const slot = (base: Omit<DeliverableSlot, "attempts" | "accepted">, match: (asset: AssetRecord) => boolean): DeliverableSlot => {
    const attempts = visible.filter(match).sort((left, right) => left.createdAt.localeCompare(right.createdAt));
    // A stale picture (its source changed after it was made, assignment C.4) is never the accepted one.
    return { ...base, attempts, accepted: [...attempts].reverse().find((asset) => asset.qcStatus === "pass" && asset.lineage === "current") };
  };
  const slots: DeliverableSlot[] = [];
  for (const character of imagedCharacters(project)) {
    const code = character.code;
    slots.push(slot({ slot: `${code}:design`, kind: "character_design", entityCode: code, characterCode: code, label: "Design" },
      (a) => a.deliverableType === "character_design" && a.entityCode === code));
    for (const view of ["front", "three_quarter", "profile", "back"]) {
      slots.push(slot({ slot: `${code}:view:${view}`, kind: "reference_view", entityCode: code, characterCode: code, view, label: view.replace("_", "-") },
        (a) => a.deliverableType === "character_reference_sheet" && a.entityCode === code && a.view === view));
    }
    for (const expression of (project.expressions ?? []).filter((e) => e.characterCode === code)) {
      slots.push(slot({ slot: `${code}:expr:${expression.id}`, kind: "expression", entityCode: code, characterCode: code, view: expression.id, label: expression.label ?? expression.id },
        (a) => a.deliverableType === "expression_set" && a.entityCode === code && a.view === expression.id));
    }
    for (const costume of project.costumes.filter((c) => c.characterCode === code)) {
      slots.push(slot({ slot: `${code}:costume:${costume.code}`, kind: "costume", entityCode: costume.code, characterCode: code, label: costume.code },
        (a) => a.deliverableType === "costume_reference" && a.entityCode === costume.code));
    }
  }
  for (const prop of project.props) {
    slots.push(slot({ slot: prop.code, kind: "prop", entityCode: prop.code, label: prop.name ?? prop.code },
      (a) => a.deliverableType === "prop_reference" && a.entityCode === prop.code));
  }
  for (const location of project.locations) {
    slots.push(slot({ slot: location.code, kind: "location", entityCode: location.code, label: location.name ?? location.code },
      (a) => a.deliverableType === "location_design" && a.entityCode === location.code));
  }
  for (const scene of project.scenes) {
    slots.push(slot({ slot: scene.code, kind: "scene_key", entityCode: scene.code, label: `${scene.code} · ${scene.timeOfDay}` },
      (a) => a.deliverableType === "scene_key" && a.entityCode === scene.code));
  }
  // Step 7: one slot per shot the shot list marks for a storyboard frame.
  for (const shot of project.shots.filter((entry) => entry.needsImage)) {
    slots.push(slot({ slot: `board:${shot.code}`, kind: "storyboard_frame", entityCode: shot.code, label: `${shot.code} · ${shot.storyboardReason ?? "storyboard"}` },
      (a) => a.deliverableType === "storyboard_frame" && a.entityCode === shot.code));
  }
  return slots;
}
