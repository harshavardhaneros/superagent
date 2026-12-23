/**
 * "Two ways in, for each reference" (How Our AI Makes a Movie, step 3): the user uploads photos of their own
 * actor (with permission) and the agents build everything else from them. Here: ingest the photos as
 * user_upload assets, then make the canonical design portrait from them. Views, expressions and costumes then
 * follow from that design exactly as for an AI-designed character.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { extname, isAbsolute, resolve } from "node:path";
import type { AssetRecord, ProjectFixture, QcReport } from "../schemas.ts";
import { buildCharacterFromUploadPrompt, inputsHash } from "../prompts/recipes.ts";
import { generateDeliverableWithRepair, sizeOf, type WorkflowDeps, type WorkflowResult } from "./run.ts";

const MIME: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg" };

type Character = ProjectFixture["characters"][number];

/** Why a character's uploads cannot be used, or undefined when they can. */
export function uploadBlocker(character: Character, baseDir = process.cwd()): string | undefined {
  if (!character.uploads?.length) return `${character.code} has no uploaded photos.`;
  if (!character.uploadConsent) return `${character.code} has uploaded photos but no recorded consent to use the face. Nothing is used without it.`;
  for (const upload of character.uploads) {
    const path = isAbsolute(upload.path) ? upload.path : resolve(baseDir, upload.path);
    if (!existsSync(path)) return `Uploaded photo ${upload.path} for ${character.code} does not exist.`;
    if (!MIME[extname(path).toLowerCase()]) return `Uploaded photo ${upload.path} must be PNG or JPEG.`;
  }
  return undefined;
}

/**
 * Store each uploaded photo once (same bytes → same asset). The consent grantor is recorded as the approver:
 * the upload is the user's own reference, not something QC or Claude approves.
 */
export function ingestCharacterUploads(deps: WorkflowDeps, project: ProjectFixture, character: Character, baseDir = process.cwd()): AssetRecord[] {
  const blocker = uploadBlocker(character, baseDir);
  if (blocker) throw new Error(blocker);
  const consent = character.uploadConsent!;
  const existing = deps.store.listAssets(project.projectId).filter((asset) => asset.deliverableType === "user_upload" && asset.entityCode === character.code);
  return character.uploads!.map((upload) => {
    const path = isAbsolute(upload.path) ? upload.path : resolve(baseDir, upload.path);
    const bytes = readFileSync(path);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const found = existing.find((asset) => asset.sha256 === sha256);
    if (found) return found;
    const mimeType = MIME[extname(path).toLowerCase()]!;
    const size = sizeOf(bytes, mimeType);
    const report: QcReport = {
      assetId: "pending",
      verdict: "pass",
      answers: [],
      reviewer: "qc-reviewer",
      workflowState: "clear",
      sawGenerationPrompt: false,
      createdAt: new Date().toISOString(),
    };
    const saved = deps.store.saveAsset({
      projectId: project.projectId,
      deliverableType: "user_upload",
      entityCode: character.code,
      promptVersion: "upload",
      recipeId: "user_upload",
      modelId: "user_upload",
      referenceAssetIds: [],
      width: size.width,
      height: size.height,
      mimeType,
      bytes,
      inputsHash: inputsHash({ upload: sha256, character: character.code }),
      qcStatus: "pass",
      workflowState: "clear",
      revision: 1,
      promptText: `User upload for ${character.code}: ${upload.path}. Not generated.`,
      view: upload.view,
      metadataExtra: { source: "user_upload", originalPath: upload.path, consent },
    }, report, `Uploaded by the user with consent from ${consent.grantedBy} (${consent.grantedAt}).`);
    return deps.store.approve(project.projectId, saved.assetId, consent.grantedBy, "User upload with recorded consent.");
  });
}

/** Ingest the uploads, then make the canonical design from them with QC (identity against the uploads is must-pass). */
export async function runCharacterFromUploads(input: { project: ProjectFixture; characterCode: string; baseDir?: string }, deps: WorkflowDeps): Promise<WorkflowResult> {
  const character = input.project.characters.find((entry) => entry.code === input.characterCode);
  if (!character) return { status: "blocked", message: `${input.characterCode} is not a character in the project.`, attempts: 0, assets: [], reports: [] };
  const blocker = uploadBlocker(character, input.baseDir);
  if (blocker) return { status: "blocked", message: blocker, attempts: 0, assets: [], reports: [] };
  const uploads = ingestCharacterUploads(deps, input.project, character, input.baseDir);
  // Front-facing photos first: they carry the most identity. Nano Banana takes at most 4 character references.
  const order = ["front", "three_quarter", "profile", "other", "back"];
  const chosen = [...uploads].sort((left, right) => order.indexOf(left.view ?? "other") - order.indexOf(right.view ?? "other")).slice(0, 4);
  const references = chosen.map((asset, index) => ({
    index: index + 1,
    assetId: asset.assetId,
    role: "user_upload" as const,
    purpose: `a photo of the real person who plays ${character.name} (${asset.view ?? "other"} view). Copy this person exactly.`,
  }));
  const prompt = buildCharacterFromUploadPrompt(input.project, character, deps.imageSize, references);
  const saved = await generateDeliverableWithRepair(deps, {
    project: input.project,
    prompt,
    sent: chosen.map((asset, index) => ({ assetId: asset.assetId, role: "user_upload" as const, purpose: references[index]!.purpose, mimeType: asset.mimeType, bytes: deps.store.readBytes(asset) })),
    inputs: { recipe: prompt.recipeId, character: character.code, uploads: chosen.map((asset) => asset.sha256) },
    persist: {
      project: input.project,
      projectId: input.project.projectId,
      deliverableType: "character_design",
      entityCode: character.code,
      designOptionId: "upload",
    },
    call: { workflowName: "character-design", workflowStep: "character_from_upload", targetKind: "character", targetId: character.code },
  });
  const passed = saved.assets.some((asset) => asset.qcStatus === "pass");
  return {
    status: passed ? "completed" : "blocked",
    message: passed
      ? `${character.code}: design made from ${uploads.length} uploaded photo(s) and QC-passed. Reference views, expressions and costumes follow from it.`
      : `${character.code}: no design from the uploads passed QC after ${saved.assets.length} attempt(s).`,
    attempts: saved.assets.length,
    assets: [...uploads, ...saved.assets],
    reports: saved.reports,
  };
}
