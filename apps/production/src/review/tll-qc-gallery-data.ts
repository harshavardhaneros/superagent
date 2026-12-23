import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ProjectFixture } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { buildGalleryFailReasons, galleryBorderClass, type GalleryTechnical } from "./tll-gallery-verdict.ts";

export interface TllGalleryItem {
  assetId: string;
  entityCode: string;
  characterName: string;
  deliverableType: string;
  stage: string;
  targetSha256: string;
  thumbUrl: string;
  verdict: string | null;
  workflowState: string | null;
  submissionId: string | null;
  recordedAt: string | null;
  checklistVersion: string | null;
  model: string | null;
  costUsd: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  cacheReadInputTokens: number | null;
  cacheCreationInputTokens: number | null;
  numTurns: number | null;
  qcStatus: string;
  answers: Array<{ item: string; answer: string; evidence: string; confidence?: number }>;
  technical: GalleryTechnical[];
  failReasons: string[];
  verdictNote: string | null;
  qcUncertaintyNote: string | null;
  border: "pass" | "fail" | "warn" | "pending";
}

export interface TllGalleryPayload {
  build: string;
  projectId: string;
  batchId: string | null;
  summary: {
    images: number;
    reviewed: number;
    pass: number;
    fail: number;
    needsPerson: number;
    totalCostUsd: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    totalCacheRead: number;
    totalCacheCreate: number;
  };
  sections: Array<{ key: string; label: string; items: TllGalleryItem[] }>;
}

function characterName(project: ProjectFixture, code: string): string {
  return project.characters.find((c) => c.code === code)?.name ?? code;
}

function loadLiveUsage(batchDir: string | null): Map<string, {
  costUsd: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  cacheReadInputTokens: number | null;
  cacheCreationInputTokens: number | null;
  numTurns: number | null;
}> {
  const map = new Map();
  if (!batchDir) return map;
  const liveDir = join(batchDir, "live");
  if (!existsSync(liveDir)) return map;
  for (const name of readdirSync(liveDir).filter((f) => f.endsWith(".json"))) {
    const body = JSON.parse(readFileSync(join(liveDir, name), "utf8")) as {
      assetId?: string;
      usage?: {
        providerReportedCostUsd?: number | null;
        inputTokens?: number | null;
        outputTokens?: number | null;
        cacheReadInputTokens?: number | null;
        cacheCreationInputTokens?: number | null;
        numTurns?: number | null;
      };
      result?: { usage?: typeof body.usage };
    };
    const m = name.match(/(ast_[a-f0-9-]+)/);
    const assetId = body.assetId ?? m?.[1];
    const usage = body.usage ?? body.result?.usage;
    if (!assetId || !usage) continue;
    const prev = map.get(assetId);
    const cost = usage.providerReportedCostUsd ?? 0;
    map.set(assetId, {
      costUsd: (prev?.costUsd ?? 0) + (cost || 0),
      inputTokens: (prev?.inputTokens ?? 0) + (usage.inputTokens ?? 0),
      outputTokens: (prev?.outputTokens ?? 0) + (usage.outputTokens ?? 0),
      cacheReadInputTokens: (prev?.cacheReadInputTokens ?? 0) + (usage.cacheReadInputTokens ?? 0),
      cacheCreationInputTokens: (prev?.cacheCreationInputTokens ?? 0) + (usage.cacheCreationInputTokens ?? 0),
      numTurns: usage.numTurns ?? prev?.numTurns ?? null,
    });
  }
  return map;
}

const SECTION_ORDER: Array<{ key: string; label: string; types: string[] }> = [
  { key: "design", label: "Character design options", types: ["character_design"] },
  { key: "reference", label: "Reference views", types: ["character_reference_sheet"] },
  { key: "expression", label: "Expression sets", types: ["expression_set"] },
];

export function loadTllGalleryData(input: {
  store: FileAssetStore;
  project: ProjectFixture;
  batchId?: string | null;
}): TllGalleryPayload {
  const projectId = input.project.projectId;
  const projectDir = input.store.projectDir(projectId);
  const batchDir = input.batchId ? join(projectDir, "claude-opus-reqc", input.batchId) : null;
  const live = loadLiveUsage(batchDir);
  const submissionDir = join(projectDir, "qc-verdict-submissions");
  const submissions = existsSync(submissionDir)
    ? readdirSync(submissionDir)
      .filter((f) => f.endsWith(".json"))
      .map((f) => JSON.parse(readFileSync(join(submissionDir, f), "utf8")) as Record<string, unknown>)
    : [];

  const assets = input.store.listAssets(projectId).filter((a) => a.mimeType.startsWith("image/") && a.lineage === "current");
  const items: TllGalleryItem[] = assets.map((asset) => {
    const subs = submissions
      .filter((s) => {
        const snap = s.packetSnapshot as { targetId?: string; asset?: { sha256?: string } } | undefined;
        return snap?.targetId === asset.assetId && snap?.asset?.sha256 === asset.sha256 && s.reviewerMode === "claude_code_opus";
      })
      .sort((a, b) => String(b.recordedAt).localeCompare(String(a.recordedAt)));
    const latest = subs[0] as {
      submissionId?: string;
      recordedAt?: string;
      verdict?: string;
      workflowState?: string;
      checklistVersion?: string;
      answers?: TllGalleryItem["answers"];
      packetSnapshot?: { technical?: GalleryTechnical[] };
    } | undefined;
    const usage = live.get(asset.assetId);
    const technical = (latest?.packetSnapshot?.technical ?? []).map((row) => ({
      item: row.item,
      result: row.result,
      evidence: row.evidence,
    }));
    const answers = latest?.answers ?? [];
    const verdict = (latest?.verdict as string) ?? null;
    const workflowState = (latest?.workflowState as string) ?? null;
    const { failReasons, verdictNote, qcUncertaintyNote } = buildGalleryFailReasons({
      verdict,
      workflowState,
      answers,
      technical,
    });
    const border = galleryBorderClass(verdict, workflowState);
    return {
      assetId: asset.assetId,
      entityCode: asset.entityCode,
      characterName: characterName(input.project, asset.entityCode),
      deliverableType: asset.deliverableType,
      stage: asset.view ?? asset.deliverableType,
      targetSha256: asset.sha256,
      thumbUrl: `/assets/${asset.assetId}.jpg`,
      verdict,
      workflowState,
      submissionId: latest?.submissionId ?? null,
      recordedAt: latest?.recordedAt ?? null,
      checklistVersion: latest?.checklistVersion ?? null,
      model: process.env.EROS_CLAUDE_QC_MODEL ?? "claude-opus-5-5",
      costUsd: usage?.costUsd ?? null,
      inputTokens: usage?.inputTokens ?? null,
      outputTokens: usage?.outputTokens ?? null,
      cacheReadInputTokens: usage?.cacheReadInputTokens ?? null,
      cacheCreationInputTokens: usage?.cacheCreationInputTokens ?? null,
      numTurns: usage?.numTurns ?? null,
      qcStatus: asset.qcStatus,
      answers,
      technical,
      failReasons,
      verdictNote,
      qcUncertaintyNote,
      border,
    };
  });

  const sections = SECTION_ORDER.map((sec) => ({
    key: sec.key,
    label: sec.label,
    items: items
      .filter((i) => sec.types.includes(i.deliverableType))
      .sort((a, b) => a.characterName.localeCompare(b.characterName) || a.stage.localeCompare(b.stage)),
  }));

  const reviewed = items.filter((i) => i.submissionId).length;
  const pass = items.filter((i) => i.verdict === "pass").length;
  const fail = items.filter((i) => i.verdict === "fail" || i.verdict === "fix").length;
  const needsPerson = items.filter((i) => i.verdict === "needs_person" || i.workflowState === "needs_person").length;

  return {
    build: "tll-qc-gallery-v2",
    projectId,
    batchId: input.batchId ?? null,
    summary: {
      images: items.length,
      reviewed,
      pass,
      fail,
      needsPerson,
      totalCostUsd: items.reduce((s, i) => s + (i.costUsd ?? 0), 0),
      totalInputTokens: items.reduce((s, i) => s + (i.inputTokens ?? 0), 0),
      totalOutputTokens: items.reduce((s, i) => s + (i.outputTokens ?? 0), 0),
      totalCacheRead: items.reduce((s, i) => s + (i.cacheReadInputTokens ?? 0), 0),
      totalCacheCreate: items.reduce((s, i) => s + (i.cacheCreationInputTokens ?? 0), 0),
    },
    sections,
  };
}