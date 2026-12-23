import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ProjectFixture } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { summarizeLookDevPackage } from "../workflows/lookdev-package.ts";

export function loadProjectLookDevDashboardSummary(store: FileAssetStore, project: ProjectFixture): {
  projectId: string;
  pipelineRunPath: string | null;
  stageLog: Array<{ stage: string; status: string; message: string; newAssets: number }>;
  assetCounts: Record<string, number>;
  qcPassByType: Record<string, number>;
  lookDev: ReturnType<typeof summarizeLookDevPackage>;
} {
  const projectDir = store.projectDir(project.projectId);
  const pipelineRunPath = [
    join(projectDir, "prj-1147-pipeline-run.json"),
    join(projectDir, "blue-hour-pipeline-run.json"),
  ].find((p) => existsSync(p)) ?? null;
  const stageLog = pipelineRunPath
    ? ((JSON.parse(readFileSync(pipelineRunPath, "utf8")) as { stageLog?: Array<{ stage: string; status: string; message: string; newAssets: number }> }).stageLog ?? [])
    : [];
  const assets = store.listAssets(project.projectId).filter((a) => a.lineage === "current");
  const assetCounts: Record<string, number> = {};
  const qcPassByType: Record<string, number> = {};
  for (const asset of assets) {
    assetCounts[asset.deliverableType] = (assetCounts[asset.deliverableType] ?? 0) + 1;
    if (asset.qcStatus === "pass") qcPassByType[asset.deliverableType] = (qcPassByType[asset.deliverableType] ?? 0) + 1;
  }
  return {
    projectId: project.projectId,
    pipelineRunPath,
    handoffBinding: project.worldHandoffBinding ?? null,
    stageLog,
    assetCounts,
    qcPassByType,
    lookDev: summarizeLookDevPackage(store, project),
  };
}