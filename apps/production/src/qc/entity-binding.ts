import type { AssetRecord, DeliverableType, ProjectFixture } from "../schemas.ts";
import type { IndependentChecklistItem } from "./checklist-v2.ts";

/**
 * Entity binding for QC packets.
 *
 * A QC checklist must only describe the one entity the image was made for
 * (the phone for a phone, DOCTOR_LOOK_01 for the doctor costume). Every
 * checklist row names its fact source as `<kind> <CODE>` (e.g. `costume DOCTOR_LOOK_01`).
 * This module says which codes each deliverable may legitimately cite and
 * rejects a packet that cites anything else. There is no "first entry" fallback.
 */

export type EntityKind = "character" | "costume" | "prop" | "location" | "scene";

/** Requested frame shape per deliverable. Single source of truth for packet + batch prep. */
export function expectedAspectRatioForDeliverable(deliverableType: DeliverableType): string {
  switch (deliverableType) {
    case "prop_reference":
      return "1:1";
    case "prop_reference_sheet":
    case "location_design":
    case "location_reference_sheet":
    case "scene_key":
    case "storyboard_frame":
    case "keyframe_first":
    case "keyframe_middle":
    case "keyframe_last":
    case "frame_patch":
      return "16:9";
    default:
      return "3:4";
  }
}

export class QcEntityBindingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QcEntityBindingError";
  }
}

/** Codes of each kind that a checklist for this asset is allowed to cite. Undefined kind = not allowed at all. */
export function allowedSourceCodes(
  project: ProjectFixture,
  asset: Pick<AssetRecord, "deliverableType" | "entityCode">,
): Partial<Record<EntityKind, Set<string>>> {
  const code = asset.entityCode;
  const set = (...codes: Array<string | undefined>) => new Set(codes.filter((c): c is string => Boolean(c)));
  switch (asset.deliverableType) {
    case "character_design":
    case "character_reference_sheet":
    case "expression_set":
      return { character: set(code) };
    case "costume_reference":
    case "costume_edit": {
      const costume = project.costumes.find((entry) => entry.code === code);
      return { costume: set(code), character: set(costume?.characterCode) };
    }
    case "prop_reference":
    case "prop_reference_sheet":
      return { prop: set(code) };
    case "location_design":
    case "location_reference_sheet":
      return { location: set(code), scene: set(...(project.scenes ?? []).filter((s) => s.locationCode === code).map((s) => s.code)) };
    case "scene_key": {
      const scene = project.scenes?.find((entry) => entry.code === code);
      return {
        scene: set(code),
        location: set(scene?.locationCode),
        character: set(...(scene?.characterCodes ?? [])),
        costume: set(...(scene?.costumeCodes ?? [])),
        prop: set(...(scene?.propCodes ?? [])),
      };
    }
    default:
      // Shot-level deliverables (keyframes, storyboard) bind through the shot; not enforced here.
      return {};
  }
}

const SOURCE_PATTERN = /^(character|costume|prop|location|scene)\s+([A-Z0-9_]+)/;

/**
 * Throw when any non-technical checklist row cites an entity this asset is not about.
 * Example: a DOCTOR_LOOK_01 costume packet whose row says `costume ANANYA_LOOK_01`.
 */
export function assertChecklistBoundToAsset(input: {
  project: ProjectFixture;
  asset: Pick<AssetRecord, "assetId" | "deliverableType" | "entityCode">;
  checklist: IndependentChecklistItem[];
}): void {
  const allowed = allowedSourceCodes(input.project, input.asset);
  if (Object.keys(allowed).length === 0) return;
  const problems: string[] = [];
  for (const row of input.checklist) {
    if (row.kind === "technical") continue;
    const match = SOURCE_PATTERN.exec(row.source ?? "");
    if (!match) continue;
    const kind = match[1] as EntityKind;
    const cited = match[2]!;
    const ok = allowed[kind];
    if (!ok || !ok.has(cited)) {
      problems.push(`${row.item} cites ${kind} ${cited}`);
    }
  }
  if (problems.length) {
    throw new QcEntityBindingError(
      `QC checklist for ${input.asset.assetId} (${input.asset.deliverableType} ${input.asset.entityCode}) is bound to the wrong entity: ${problems.join("; ")}.`,
    );
  }
}

/** Hand-off placeholders ("As described in world bible") are not requirements; drop them. */
export function isPlaceholderFact(value: string | undefined): boolean {
  return !value || /^\s*(as described( in [a-z ]+)?|tbd|todo|unknown|n\/a|not specified|none)\.?\s*$/i.test(value);
}

export function meaningfulFacts(values: Array<string | undefined>): string[] {
  return values.flatMap((value) => (value ?? "").split(/;\s*/)).map((part) => part.trim()).filter((part) => !isPlaceholderFact(part));
}

/**
 * Costume card lines sometimes mix the base look with scene-specific states
 * ("…, sneakers; clothes soaked in SC004 rain; hospital gown in SC007"). A costume reference shows
 * the base look; clauses that name a scene code are scene variants, judged in those scenes' frames.
 */
export function splitCostumeGarments(garments: string[]): { base: string[]; sceneVariants: string[] } {
  const parts = garments.flatMap((g) => g.split(/;\s*/)).map((p) => p.trim()).filter(Boolean);
  const sceneVariants = parts.filter((p) => /\bSC\d{3}\b/.test(p));
  const base = parts.filter((p) => !/\bSC\d{3}\b/.test(p) && !isPlaceholderFact(p));
  return { base: base.length ? base : parts.filter((p) => !isPlaceholderFact(p)), sceneVariants };
}

/** Text the prop must show (phone display, signature, labels). Such text is wanted, not "unwanted text". */
export function propRequiresVisibleText(description: string): boolean {
  return /\b(display(s|ing)?|reads|shows the (time|text|words)|notification|signature|written|label(led)?|caption|screen text)\b/i.test(description)
    // "screen shows CLOSE SIGNAL 9 TONIGHT": quoted or capitalised words on a screen are required text.
    || /\b(screen|display|sign|board)\s+(shows|says|reads)\b/i.test(description)
    || /["“][^"”]{3,}["”]/.test(description);
}
