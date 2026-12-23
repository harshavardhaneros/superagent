import { isShotFrame } from "./storyboard-checklist.ts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { AssetRecord, ProjectFixture } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { buildImageChecklist, type ApprovedReference } from "./checklist-v2.ts";
import { expectedAspectRatioForDeliverable } from "./entity-binding.ts";
import { buildIndependentPacket, type IndependentQcPacket } from "./independent.ts";
import { probeStillImage, type MediaProbeResult } from "./media-probe.ts";
import { resolveTaskQcMetadata } from "./task-qc-registry.ts";
import { faceHalves } from "./mark-view.ts";
import { referenceQcRole } from "./reference-roles.ts";
import { createHash } from "node:crypto";
import { measureImage } from "./review.ts";
import { technicalChecks, type TechnicalCheck } from "./technical-v2.ts";
import { qcApprovedReferences } from "./tll-canonical-design.ts";
import { worldBibleQcContext, type WorldBibleQcContext } from "./world-bible-qc-context.ts";
import { assertPacketIdentityMatchesAsset } from "./qc-packet-identity-validation.ts";
import { assertPrj1147ReferenceViewIdentityReference } from "./prj-1147-reference-view-validation.ts";

export interface QcPacketImageEvidence {
  role: "target" | "reference";
  label: string;
  assetId: string;
  sha256: string;
  mimeType: string;
  bytes: Buffer;
}

export interface WorldBibleFacts {
  entityCode: string;
  characterName?: string;
  characterCard?: Record<string, unknown>;
  locationCode?: string;
  shotCode?: string;
}

export interface QcPacketForAsset {
  projectId: string;
  assetId: string;
  sha256: string;
  inputsHash: string;
  taskType: string;
  checklistVersion: string;
  semanticReviewerMode: "defer_to_agent" | "local_qwen" | "paid_agent" | "claude_code_opus";
  packet: IndependentQcPacket;
  checklist: ReturnType<typeof buildImageChecklist>;
  technical: TechnicalCheck[];
  probe: MediaProbeResult;
  worldBible: WorldBibleFacts;
  worldBibleQc: WorldBibleQcContext;
  images: QcPacketImageEvidence[];
  toolProvenance: {
    imageMeasurement: string;
    mediaProbe: string;
    faceScorer: "none";
    semanticReviewer: "pending_agent" | "local_qwen" | "paid_agent" | "claude_code_opus";
  };
}

export function approvedReferences(store: FileAssetStore, projectId: string, asset: AssetRecord): ApprovedReference[] {
  return asset.referenceAssetIds.map((id) => {
    const ref = store.getAsset(projectId, id);
    return {
      assetId: ref.assetId,
      sha256: ref.sha256,
      role: referenceQcRole(ref, asset.deliverableType),
      approved: ref.approval.state === "approved",
      lineage: ref.lineage,
      deliverableType: ref.deliverableType,
      view: ref.view,
      entityCode: ref.entityCode,
    };
  });
}

export function worldBibleFactsForAsset(project: ProjectFixture, asset: AssetRecord, shotCode?: string): WorldBibleFacts {
  const character = project.characters.find((entry) => entry.code === asset.entityCode);
  const shot = shotCode ? project.shots.find((entry) => entry.code === shotCode) : project.shots.find((entry) => entry.characterCodes.includes(asset.entityCode));
  return {
    entityCode: asset.entityCode,
    characterName: character?.name,
    characterCard: character
      ? {
        code: character.code,
        name: character.name,
        ageYears: character.ageYears,
        presentation: character.presentation,
        appearance: character.appearance,
        marks: character.marks,
        hair: character.hair,
        eyes: character.eyes,
        skinTone: character.skinTone,
        build: character.build,
      }
      : undefined,
    locationCode: shot?.locationCode,
    shotCode: shot?.code,
  };
}

function cropLabel(side: "screen-left" | "screen-right"): string {
  return `crop:${side}-face`;
}

/** Full-quality bytes attached to the packet; MCP serves v2multi-sized review copies per picture. */
export function collectQcPacketImages(input: {
  store: FileAssetStore;
  projectId: string;
  target: { assetId: string; sha256: string; mimeType: string; bytes: Buffer; deliverableType: string };
  references: ApprovedReference[];
}): QcPacketImageEvidence[] {
  const images: QcPacketImageEvidence[] = [];
  for (const reference of input.references.filter((r) => r.approved && r.lineage === "current")) {
    const stored = input.store.getAsset(input.projectId, reference.assetId);
    images.push({
      role: "reference",
      // The entity code tells the reviewer whose picture this is (a two-person storyboard frame has two front views).
      label: `reference:${stored.entityCode}:${stored.view ?? stored.deliverableType}:${stored.assetId}`,
      assetId: stored.assetId,
      sha256: stored.sha256,
      mimeType: stored.mimeType,
      bytes: input.store.readBytes(stored),
    });
  }
  images.push({
    role: "target",
    label: `target:${input.target.deliverableType}:${input.target.assetId}`,
    assetId: input.target.assetId,
    sha256: input.target.sha256,
    mimeType: input.target.mimeType,
    bytes: input.target.bytes,
  });
  try {
    const halves = faceHalves(input.target.bytes);
    images.push({
      role: "target",
      label: cropLabel("screen-left"),
      assetId: input.target.assetId,
      sha256: createHash("sha256").update(halves.left).digest("hex"),
      mimeType: "image/png",
      bytes: halves.left,
    });
    images.push({
      role: "target",
      label: cropLabel("screen-right"),
      assetId: input.target.assetId,
      sha256: createHash("sha256").update(halves.right).digest("hex"),
      mimeType: "image/png",
      bytes: halves.right,
    });
  } catch {
    // non-PNG or undecodable target: whole image only
  }
  return images;
}

/**
 * v2multi-style packet for one stored image: checklist, measurements, labelled image bytes.
 * Never includes the generation prompt.
 */
export function getQcPacketForAsset(input: {
  store: FileAssetStore;
  project: ProjectFixture;
  asset: AssetRecord;
  aspectRatio?: string;
  expressionId?: string;
  referenceView?: string;
  shotCode?: string;
  semanticReviewerMode?: "defer_to_agent" | "local_qwen" | "paid_agent" | "claude_code_opus";
}): QcPacketForAsset {
  // Per-deliverable frame shape: a 16:9 location or 1:1 prop must never be measured against portrait 3:4.
  const aspectRatio = input.aspectRatio ?? expectedAspectRatioForDeliverable(input.asset.deliverableType);
  // A storyboard frame is stored under its shot code; without it the checklist and world-bible context find no shot.
  const shotCode = input.shotCode ?? (isShotFrame(input.asset.deliverableType) ? input.asset.entityCode : undefined);
  const bytes = input.store.readBytes(input.asset);
  const references = qcApprovedReferences(input.store, input.project.projectId, input.asset, input.project);
  const measured = measureImage(bytes, input.asset.mimeType);
  // When the picture was made from an accepted scene key, measure its colour against that key (WP5:
  // "colour statistics against the scene key"). Without this, colour_match is must-pass but never measured.
  const sceneRef = references.find((reference) => reference.role === "scene_key" && reference.approved && reference.lineage === "current");
  const sceneColour = sceneRef ? measureImage(input.store.readBytes(input.store.getAsset(input.project.projectId, sceneRef.assetId)), "image/png").colour : undefined;
  const technical = technicalChecks({ measured, aspectRatio, sceneMean: sceneColour ? { r: sceneColour.meanR, g: sceneColour.meanG, b: sceneColour.meanB } : null });
  const probe = probeStillImage(bytes, input.asset.mimeType);
  const checklist = buildImageChecklist({
    deliverableType: input.asset.deliverableType,
    project: input.project,
    entityCode: input.asset.entityCode,
    shotCode,
    expressionId: input.expressionId ?? input.asset.view,
    referenceView: input.referenceView ?? (input.asset.deliverableType === "character_reference_sheet" ? input.asset.view : undefined),
    references,
  });
  const images = collectQcPacketImages({
    store: input.store,
    projectId: input.project.projectId,
    target: {
      assetId: input.asset.assetId,
      sha256: input.asset.sha256,
      mimeType: input.asset.mimeType,
      bytes,
      deliverableType: input.asset.deliverableType,
    },
    references,
  });
  const packet = buildIndependentPacket({
    asset: {
      assetId: input.asset.assetId,
      deliverableType: input.asset.deliverableType,
      width: input.asset.width,
      height: input.asset.height,
      mimeType: input.asset.mimeType,
      sha256: input.asset.sha256,
      inputsHash: input.asset.inputsHash,
      lineage: input.asset.lineage,
      revision: input.asset.revision,
    },
    references,
    checklist,
    technical,
    images: images.map((image) => ({ label: image.label, mimeType: image.mimeType })),
  });
  const meta = resolveTaskQcMetadata(input.asset.deliverableType);
  const mode = input.semanticReviewerMode ?? "defer_to_agent";
  let promptText = "";
  try {
    promptText = readFileSync(join(input.store.projectDir(input.project.projectId), "assets", input.asset.assetId, "prompt.txt"), "utf8");
  } catch {
    promptText = "";
  }
  if (promptText.length > 12 && JSON.stringify({ packet, worldBible: worldBibleFactsForAsset(input.project, input.asset, shotCode) }).includes(promptText)) {
    throw new Error("The QC packet would include the generation prompt.");
  }
  const worldBibleQc = worldBibleQcContext({
    project: input.project,
    asset: input.asset,
    expressionId: input.expressionId,
    referenceView: input.referenceView,
    shotCode,
  });
  assertPacketIdentityMatchesAsset({ asset: input.asset, checklist, worldBibleQc, project: input.project });
  const identityRef = references.find((r) => r.approved && r.deliverableType === "character_design");
  assertPrj1147ReferenceViewIdentityReference({
    store: input.store,
    project: input.project,
    asset: input.asset,
    attachedDesignAssetId: identityRef?.assetId,
  });
  return {
    projectId: input.project.projectId,
    assetId: input.asset.assetId,
    sha256: input.asset.sha256,
    inputsHash: input.asset.inputsHash,
    taskType: meta.taskType,
    checklistVersion: meta.checklistVersion,
    semanticReviewerMode: mode,
    packet,
    checklist,
    technical,
    probe,
    worldBible: worldBibleFactsForAsset(input.project, input.asset, shotCode),
    worldBibleQc,
    images,
    toolProvenance: {
      imageMeasurement: "measureImage+technical-v2",
      mediaProbe: probe.tool,
      faceScorer: "none",
      semanticReviewer: mode === "defer_to_agent" ? "pending_agent" : mode,
    },
  };
}