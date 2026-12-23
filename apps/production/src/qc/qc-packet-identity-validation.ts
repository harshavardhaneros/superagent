import type { AssetRecord, ProjectFixture } from "../schemas.ts";
import type { IndependentChecklistItem } from "./checklist-v2.ts";
import { assertChecklistBoundToAsset, QcEntityBindingError } from "./entity-binding.ts";
import type { WorldBibleQcContext } from "./world-bible-qc-context.ts";

export class QcPacketIdentityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QcPacketIdentityError";
  }
}

/** Reject packets whose checklist / world_bible_qc identity disagrees with the asset or manifest prop code. */
export function assertPacketIdentityMatchesAsset(input: {
  asset: AssetRecord;
  checklist: IndependentChecklistItem[];
  worldBibleQc: WorldBibleQcContext;
  /** When given, every checklist row's `source` must cite only this asset's own entity (or its declared parts). */
  project?: ProjectFixture;
}): void {
  const { asset, checklist, worldBibleQc } = input;

  if (input.project) {
    try {
      assertChecklistBoundToAsset({ project: input.project, asset, checklist });
    } catch (error) {
      if (error instanceof QcEntityBindingError) throw new QcPacketIdentityError(error.message);
      throw error;
    }
  }

  if (asset.deliverableType === "character_reference_sheet" && asset.view) {
    const viewRow = checklist.find((entry) => entry.item === "requested_view_match");
    const norm = (value: string) => value.replaceAll("_", " ").replaceAll("-", " ").toLowerCase();
    if (viewRow?.checkable && !norm(viewRow.expected).includes(norm(asset.view))) {
      throw new QcPacketIdentityError(
        `View mismatch on ${asset.assetId}: asset view ${asset.view} vs checklist expected "${viewRow.expected}".`,
      );
    }
  }

  if (asset.deliverableType === "character_design" || asset.deliverableType === "character_reference_sheet") {
    const character = worldBibleQc.character as { code?: string } | undefined;
    if (!character?.code) {
      throw new QcPacketIdentityError(`Missing world_bible_qc.character for asset ${asset.assetId} (${asset.entityCode}).`);
    }
    if (character.code !== asset.entityCode) {
      throw new QcPacketIdentityError(
        `Character identity mismatch for ${asset.assetId}: asset ${asset.entityCode} vs packet ${character.code}.`,
      );
    }
  }

  if (asset.deliverableType === "prop_reference" || asset.deliverableType === "prop_reference_sheet") {
    const prop = worldBibleQc.prop as { code?: string; description?: string } | undefined;
    if (!prop?.code) {
      throw new QcPacketIdentityError(`Missing world_bible_qc.prop for asset ${asset.assetId} (${asset.entityCode}).`);
    }
    if (prop.code !== asset.entityCode) {
      throw new QcPacketIdentityError(
        `Prop identity mismatch for ${asset.assetId}: asset entity ${asset.entityCode} vs packet prop ${prop.code}.`,
      );
    }
    const row = checklist.find((entry) => entry.item === "prop_object_design");
    if (row?.checkable) {
      if (!row.source.includes(prop.code)) {
        throw new QcPacketIdentityError(
          `Checklist prop_object_design source "${row.source}" does not name ${prop.code}.`,
        );
      }
    }
    return;
  }

  if (asset.deliverableType === "costume_reference" || asset.deliverableType === "costume_edit") {
    const costume = worldBibleQc.costume as { code?: string } | undefined;
    if (!costume?.code) {
      throw new QcPacketIdentityError(`Missing world_bible_qc.costume for asset ${asset.assetId} (${asset.entityCode}).`);
    }
    if (costume.code !== asset.entityCode) {
      throw new QcPacketIdentityError(
        `Costume identity mismatch for ${asset.assetId}: asset ${asset.entityCode} vs packet costume ${costume.code}.`,
      );
    }
    for (const row of checklist) {
      if ((row.item === "costume_story_day" || row.item === "costume_fabric_colour_garments") && row.checkable && !row.source.includes(asset.entityCode)) {
        throw new QcPacketIdentityError(`Checklist ${row.item} source "${row.source}" does not name ${asset.entityCode}.`);
      }
    }
    return;
  }

  if (asset.deliverableType === "location_design" || asset.deliverableType === "location_reference_sheet") {
    const location = worldBibleQc.location as { code?: string } | undefined;
    if (location?.code && location.code !== asset.entityCode) {
      throw new QcPacketIdentityError(
        `Location identity mismatch for ${asset.assetId}: asset ${asset.entityCode} vs packet ${location.code}.`,
      );
    }
  }
}