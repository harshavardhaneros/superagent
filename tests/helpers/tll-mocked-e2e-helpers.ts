import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { patternedPng } from "../../src/image/png.ts";
import { semanticItems } from "../../src/qc/semantic-reviewer.ts";
import { startReviewServer } from "../../src/review/server.ts";
import type { ImageRequest, ImageResponse, ProjectFixture, QcReport } from "../../src/schemas.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import type { FileAssetStore } from "../../src/storage/fs-store.ts";
import { advancePipeline, type AdvanceResult } from "../../src/workflows/advance.ts";
import { runCharacterDesign } from "../../src/workflows/run.ts";
import type { WorkflowDeps } from "../../src/workflows/run.ts";
import { mockSemanticPassAnswers } from "./v2-simple-semantic-mock.ts";

export const TLL_PROJECT: ProjectFixture = projectFixtureSchema.parse(
  JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")),
);

function semanticEvidenceFor(item: string): string {
  if (item === "mark_side" || item === "screen_side" || item === "accessories" || item === "character_positions") {
    return "Kavya sits screen-right; facing camera, that is her own left third. Signage screen-left matches the shot card.";
  }
  // Like the real reviewer, state the side mapping: rows that name an own side (a scar, a mole) require it.
  return `${mockSemanticPassAnswers([{ item }])[0]!.evidence} Screen-left is the person's own right; screen-right is their own left.`;
}

function pngForAspectRatio(ratio: string): Buffer {
  if (ratio === "16:9") return patternedPng(160, 90);
  if (ratio === "1:1") return patternedPng(80, 80);
  return patternedPng(64, 80);
}

export function tllWorkflowDeps(store: FileAssetStore): WorkflowDeps {
  return {
    store,
    provider: {
      id: "nano-banana" as const,
      modelId: "gemini-nano-banana-3",
      mock: true,
      async generate(request: ImageRequest): Promise<ImageResponse> {
        const bytes = pngForAspectRatio(request.aspectRatio ?? "1:1");
        return {
          modelId: "gemini-nano-banana-3",
          mimeType: "image/png",
          bytes,
          referenceAssetIds: request.references.map((item) => item.assetId),
        };
      },
    },
    imageSize: "1K" as const,
    semanticReviewer: async (request: { checklist: Parameters<typeof semanticItems>[0] }) => ({
      runtimeReady: true,
      instruction: "Compare the pictures only.",
      answers: semanticItems(request.checklist).map((item) => ({
        item: item.item,
        answer: "pass" as const,
        evidence: semanticEvidenceFor(item.item),
        confidence: 0.95,
      })),
    }),
  };
}

export async function studioApprove(store: FileAssetStore, project: ProjectFixture, assetId: string): Promise<number> {
  const started = await startReviewServer({ store, projectId: project.projectId, project, port: 0 });
  try {
    const response = await fetch(new URL("/api/decisions", started.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        projectId: project.projectId,
        assetId,
        decision: "approve",
        reviewer: "harsha.studio",
        note: "Mocked E2E studio approval.",
      }),
    });
    return response.status;
  } finally {
    await new Promise<void>((resolve) => started.server.close(() => resolve()));
  }
}

export async function approveAllDeliverables(store: FileAssetStore, project: ProjectFixture, deliverableType: string): Promise<number> {
  let count = 0;
  const pending = store.listAssets(project.projectId).filter(
    (item) => item.deliverableType === deliverableType && item.lineage === "current" && item.approval.state !== "approved",
  );
  for (const asset of pending) {
    const status = await studioApprove(store, project, asset.assetId);
    assertStudioOk(status, asset.assetId);
    count += 1;
  }
  return count;
}

function assertStudioOk(status: number, assetId: string): void {
  if (status !== 200) {
    throw new Error(`Studio approve failed for ${assetId} with HTTP ${status}`);
  }
}

export async function advanceRefsForCharacter(
  deps: WorkflowDeps,
  project: ProjectFixture,
  characterCode: string,
): Promise<AdvanceResult> {
  let result = await advancePipeline(deps, project, characterCode);
  while (result.stage === "reference_views" && result.generated.length > 0) {
    result = await advancePipeline(deps, project, characterCode);
  }
  return result;
}

export async function runExpressionsForCharacter(
  deps: WorkflowDeps,
  project: ProjectFixture,
  characterCode: string,
): Promise<AdvanceResult> {
  return advancePipeline(deps, project, characterCode, { autoStartExpressions: true });
}

/** Both characters: QC-pass designs, four studio-approved reference views each, all required expressions QC-pass. */
const TECHNICAL_QC = ["image_readable", "aspect_ratio", "not_blank", "no_unwanted_text", "no_watermark"] as const;

/** Temp-store only: align authoritative QC pass when v1 location gaps force fail despite mock semantic pass. */
export function syntheticAuthoritativePass(store: FileAssetStore, projectId: string, assetId: string): void {
  const report: QcReport = {
    assetId,
    verdict: "pass",
    answers: TECHNICAL_QC.map((item) => ({
      item,
      mustPass: true,
      answer: "pass" as const,
      evidence: "Deterministic mock pass for temp-store pipeline verification.",
      source: "deterministic" as const,
    })),
    reviewer: "qc-reviewer",
    sawGenerationPrompt: false,
    createdAt: new Date().toISOString(),
  };
  const asset = store.getAsset(projectId, assetId);
  const qcDir = join(store.projectDir(projectId), "assets", assetId);
  writeFileSync(join(qcDir, "qc-authoritative.json"), JSON.stringify(report, null, 2));
  writeFileSync(join(qcDir, "qc.json"), JSON.stringify(report, null, 2));
  const updated = { ...asset, qcStatus: "pass" as const, workflowState: "clear" as const };
  writeFileSync(join(store.projectDir(projectId), "assets", assetId, "metadata.json"), JSON.stringify(updated, null, 2));
  writeFileSync(
    join(store.projectDir(projectId), "manifest.json"),
    JSON.stringify({
      projectId,
      assets: store.listAssets(projectId).map((row) => (row.assetId === assetId ? updated : row)),
    }, null, 2),
  );
  mkdirSync(join(store.projectDir(projectId), "qc-evaluations"), { recursive: true });
  writeFileSync(
    join(store.projectDir(projectId), "qc-evaluations", `${assetId}.json`),
    JSON.stringify({
      assetId,
      sha256: updated.sha256,
      inputsHash: updated.inputsHash,
      packetId: `pkt_mock_${assetId}`,
      lineage: "current",
      verdict: "pass",
      semanticAvailable: true,
      semanticallySelectable: false,
      storedReviewer: "qc-reviewer",
      independentReviewer: "qc-reviewer",
      sawGenerationPrompt: false,
      approvalWritten: false,
    }, null, 2),
  );
}

export async function bootstrapTllLookDev(store: FileAssetStore, deps: WorkflowDeps, project: ProjectFixture = TLL_PROJECT): Promise<void> {
  await runCharacterDesign({ project, characterCode: "CHAR_KAVYA", candidateCount: 1, maxAttempts: 1 }, deps);
  await runCharacterDesign({ project, characterCode: "CHAR_ARJUN", candidateCount: 1, maxAttempts: 1 }, deps);
  await advanceRefsForCharacter(deps, project, "CHAR_KAVYA");
  await advanceRefsForCharacter(deps, project, "CHAR_ARJUN");
  await approveAllDeliverables(store, project, "character_reference_sheet");
  await runExpressionsForCharacter(deps, project, "CHAR_KAVYA");
  await runExpressionsForCharacter(deps, project, "CHAR_ARJUN");
}