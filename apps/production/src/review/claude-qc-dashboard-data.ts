import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ProjectFixture } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { labelledFaceCropsFromTarget } from "../qc/face-crops.ts";

export const CLAUDE_QC_DASHBOARD_BUILD = "2026-12-17-tll-ak";

export interface ClaudeQcDashboardRow {
  characterName: string;
  entityCode: string;
  assetId: string;
  stage: string;
  deliverableType: string;
  targetSha256: string;
  referenceHashes: Record<string, string>;
  submissionId: string | null;
  recordedAt: string | null;
  reviewer: string | null;
  reviewerMode: string | null;
  model: string | null;
  verdict: string | null;
  workflowState: string | null;
  checklistVersion: string | null;
  answers: Array<{ item: string; answer: string; evidence: string; confidence?: number }>;
  /** All Claude Opus submissions for this asset+sha, newest first (append-only history). */
  submissionHistory: Array<{
    submissionId: string;
    recordedAt: string;
    verdict: string | null;
    workflowState: string | null;
    batchTag: string | null;
  }>;
  historicalQcVerdict: string;
  batchId: string | null;
  liveCostUsd: number | null;
  targetImageUrl: string;
  referenceImageUrls: Array<{ assetId: string; label: string; url: string }>;
  faceCropUrls: Array<{ label: string; url: string }>;
}

export interface ClaudeQcDashboardPayload {
  build: string;
  projectId: string;
  batchId: string | null;
  summary: {
    reviewed: number;
    pass: number;
    fail: number;
    needsPerson: number;
    blockedOrPending: number;
    totalCostUsd: number;
  };
  rows: ClaudeQcDashboardRow[];
}

function characterName(project: ProjectFixture, code: string): string {
  return project.characters.find((c) => c.code === code)?.name ?? code;
}

function loadLiveResults(batchDir: string): Map<string, { costUsd: number | null; ok: boolean }> {
  const map = new Map<string, { costUsd: number | null; ok: boolean }>();
  const liveDir = join(batchDir, "live");
  if (!existsSync(liveDir)) return map;
  for (const name of readdirSync(liveDir).filter((f) => f.endsWith(".json") && (f.startsWith("ast_") || f.includes("-ast_")))) {
    const body = JSON.parse(readFileSync(join(liveDir, name), "utf8")) as {
      assetId?: string;
      ok?: boolean;
      usage?: { providerReportedCostUsd?: number | null };
      result?: { ok?: boolean; usage?: { providerReportedCostUsd?: number | null } };
    };
    const assetId = body.assetId ?? (() => {
      const m = name.match(/(ast_[a-f0-9-]+)/);
      return m?.[1];
    })();
    const costUsd = body.usage?.providerReportedCostUsd ?? body.result?.usage?.providerReportedCostUsd ?? null;
    const ok = body.ok === true || body.result?.ok === true;
    if (assetId) {
      const prev = map.get(assetId);
      map.set(assetId, {
        ok: ok || prev?.ok === true,
        costUsd: (prev?.costUsd ?? 0) + (costUsd ?? 0),
      });
    }
  }
  return map;
}

export function loadClaudeQcDashboardData(input: {
  store: FileAssetStore;
  project: ProjectFixture;
  batchId?: string;
  assetIds?: string[];
}): ClaudeQcDashboardPayload {
  const projectId = input.project.projectId;
  const projectDir = input.store.projectDir(projectId);
  const batchId = input.batchId ?? null;
  const batchDir = batchId ? join(projectDir, "claude-opus-reqc", batchId) : null;
  const liveByAsset = batchDir ? loadLiveResults(batchDir) : new Map();
  const submissionDir = join(projectDir, "qc-verdict-submissions");
  const submissions = existsSync(submissionDir)
    ? readdirSync(submissionDir)
      .filter((f) => f.endsWith(".json"))
      .map((f) => JSON.parse(readFileSync(join(submissionDir, f), "utf8")) as Record<string, unknown>)
    : [];

  const assetIds = input.assetIds ?? [];
  const rows: ClaudeQcDashboardRow[] = [];

  for (const assetId of assetIds) {
    const asset = input.store.getAsset(projectId, assetId);
    const entityCode = asset.entityCode;
    const refs: Record<string, string> = {};
    const referenceImageUrls: ClaudeQcDashboardRow["referenceImageUrls"] = [];
    for (const refId of asset.referenceAssetIds) {
      const ref = input.store.getAsset(projectId, refId);
      refs[refId] = ref.sha256;
      referenceImageUrls.push({
        assetId: refId,
        label: ref.view ?? ref.deliverableType,
        url: `/image/${projectId}/${refId}`,
      });
    }
    const claudeSubs = submissions
      .filter((s) => {
        const snap = s.packetSnapshot as { targetId?: string; asset?: { sha256?: string } } | undefined;
        return snap?.targetId === assetId
          && snap?.asset?.sha256 === asset.sha256
          && s.reviewerMode === "claude_code_opus";
      })
      .sort((a, b) => String(b.recordedAt).localeCompare(String(a.recordedAt)));
    const submissionHistory = claudeSubs.map((s) => ({
      submissionId: String(s.submissionId ?? ""),
      recordedAt: String(s.recordedAt ?? ""),
      verdict: (s.verdict as string | null) ?? null,
      workflowState: (s.workflowState as string | null) ?? null,
      batchTag: (s.batchId as string | null) ?? null,
    }));
    const latest = claudeSubs[0] as {
      submissionId?: string;
      recordedAt?: string;
      reviewer?: string;
      reviewerMode?: string;
      verdict?: string;
      workflowState?: string;
      checklistVersion?: string;
      answers?: ClaudeQcDashboardRow["answers"];
    } | undefined;

    const live = liveByAsset.get(assetId);
    const faceCropUrls: ClaudeQcDashboardRow["faceCropUrls"] = [];
    try {
      const crops = labelledFaceCropsFromTarget(input.store.readBytes(asset));
      for (const crop of crops) {
        faceCropUrls.push({
          label: crop.label,
          url: `/crop/${projectId}/${assetId}/${crop.label === "SCREEN-LEFT" ? "screen-left" : "screen-right"}.png`,
        });
      }
    } catch {
      // no crops
    }

    rows.push({
      characterName: characterName(input.project, entityCode),
      entityCode,
      assetId,
      stage: asset.view ?? asset.deliverableType,
      deliverableType: asset.deliverableType,
      targetSha256: asset.sha256,
      referenceHashes: refs,
      submissionId: latest?.submissionId ?? null,
      recordedAt: latest?.recordedAt ?? null,
      reviewer: latest?.reviewer ?? null,
      reviewerMode: latest?.reviewerMode ?? null,
      model: process.env.EROS_CLAUDE_QC_MODEL ?? "claude-opus-5-5",
      verdict: latest?.verdict ?? (live?.ok === false ? "blocked" : null),
      workflowState: latest?.workflowState ?? null,
      checklistVersion: latest?.checklistVersion ?? null,
      answers: latest?.answers ?? [],
      submissionHistory,
      historicalQcVerdict: asset.qcStatus,
      batchId,
      liveCostUsd: live?.costUsd ?? null,
      targetImageUrl: `/image/${projectId}/${assetId}`,
      referenceImageUrls,
      faceCropUrls,
    });
  }

  const pass = rows.filter((r) => r.verdict === "pass").length;
  const fail = rows.filter((r) => r.verdict === "fail" || r.verdict === "fix").length;
  const needsPerson = rows.filter((r) => r.workflowState === "needs_person" || r.verdict === "needs_person").length;
  const reviewed = rows.filter((r) => r.submissionId).length;
  const blockedOrPending = rows.length - reviewed;
  const totalCostUsd = rows.reduce((s, r) => s + (r.liveCostUsd ?? 0), 0);

  return {
    build: CLAUDE_QC_DASHBOARD_BUILD,
    projectId,
    batchId,
    summary: { reviewed, pass, fail, needsPerson, blockedOrPending, totalCostUsd },
    rows,
  };
}