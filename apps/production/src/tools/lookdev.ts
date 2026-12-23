import { z } from "zod";
import { submitQcVerdict as buildVerdict } from "../qc/packet.ts";
import { recordReviewDecision } from "../review/decisions.ts";
import { projectFixtureSchema, type ProjectFixture } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import type { WorkflowDeps } from "../workflows/run.ts";
import { sheetStartBlock } from "../workflows/gates.ts";
import { requestElementSources, runCharacterDesign, runExpressions, runReferenceSheet } from "../workflows/run.ts";

/**
 * Local stand-in for the look-development tool names in Harsha's Module 2.
 * This process has no Production API or second MCP server. The functions call the existing runner.
 */

export const requestDesignOptionsInput = z.object({
  project: projectFixtureSchema,
  characterCode: z.string().min(2),
  hero: z.boolean().default(true),
});

export const chooseImageInput = z.object({
  projectId: z.string().min(3),
  assetId: z.string().min(4),
  reviewer: z.string().min(2),
});

export const requestSheetInput = z.object({
  project: projectFixtureSchema,
  characterCode: z.string().min(2),
  identityAssetId: z.string().min(4),
});

export const requestExpressionsInput = z.object({
  project: projectFixtureSchema,
  characterCode: z.string().min(2),
  responseLost: z.boolean().optional(),
});

export async function requestDesignOptions(input: z.infer<typeof requestDesignOptionsInput>, deps: WorkflowDeps) {
  const parsed = requestDesignOptionsInput.parse(input);
  const result = await runCharacterDesign({
    project: parsed.project,
    characterCode: parsed.characterCode,
    candidateCount: parsed.hero ? 3 : 1,
    maxAttempts: 1,
  }, deps);
  return {
    tool: "request_design_options" as const,
    selected: false,
    assets: result.assets.map((asset) => ({ assetId: asset.assetId, approval: asset.approval.state, qcStatus: asset.qcStatus })),
  };
}

export function chooseImage(store: FileAssetStore, input: z.infer<typeof chooseImageInput>) {
  const parsed = chooseImageInput.parse(input);
  const decision = recordReviewDecision(store, { projectId: parsed.projectId, assetId: parsed.assetId, decision: "approve", reviewer: parsed.reviewer });
  return { tool: "choose_image" as const, assetId: decision.asset.assetId, approval: decision.asset.approval.state, qcStatus: decision.asset.qcStatus };
}

export async function requestSheet(input: z.infer<typeof requestSheetInput>, deps: WorkflowDeps) {
  const parsed = requestSheetInput.parse(input);
  const chosen = deps.store.getAsset(parsed.project.projectId, parsed.identityAssetId);
  const block = sheetStartBlock(deps.store, parsed.project.projectId, chosen, parsed.project);
  if (block) throw new Error(block);
  const result = await runReferenceSheet({ project: parsed.project, characterCode: parsed.characterCode, identityAssetId: parsed.identityAssetId }, deps);
  return {
    tool: "request_sheet" as const,
    assets: result.assets.map((asset) => ({ assetId: asset.assetId, view: asset.view, parentAssetId: asset.parentAssetId, approval: asset.approval.state })),
  };
}

export async function requestExpressions(input: z.infer<typeof requestExpressionsInput>, deps: WorkflowDeps) {
  const parsed = requestExpressionsInput.parse(input);
  const result = await runExpressions(parsed, deps);
  return {
    tool: "request_expressions" as const,
    status: result.status,
    assets: result.assets.map((asset) => ({ assetId: asset.assetId, view: asset.view, qcStatus: asset.qcStatus, approval: asset.approval.state, referenceAssetIds: asset.referenceAssetIds })),
    g1Locked: false as const,
  };
}

export function requestElement(store: FileAssetStore, project: ProjectFixture, characterCode: string) {
  return { tool: "request_element" as const, ...requestElementSources(store, project, characterCode) };
}

export function recordReferenceLibrary(_store: FileAssetStore, _project: ProjectFixture, _characterCode: string, _reviewer: string): never {
  throw new Error("G1 is not locked. A script cannot record the reference-library approval. Use the review page.");
}

export function chooseLook(store: FileAssetStore, projectId: string): { tool: "choose_look"; g1Locked: false; approvedSheets: string[] } {
  const approved = store.listAssets(projectId).filter((asset) => asset.deliverableType === "character_reference_sheet" && asset.approval.state === "approved" && asset.lineage === "current");
  return { tool: "choose_look", g1Locked: false, approvedSheets: approved.map((asset) => asset.assetId) };
}

export function verdictDoesNotApprove(input: { assetId: string; item: string }) {
  return buildVerdict({
    assetId: input.assetId,
    checklist: [{ item: input.item, mustPass: true }],
    answers: [{ item: input.item, answer: "pass", evidence: "The painted sample shows the required visible fact.", confidence: 0.9 }],
  });
}
