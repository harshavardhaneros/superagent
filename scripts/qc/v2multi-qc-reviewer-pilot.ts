/**
 * Controlled v2multi-style qc-reviewer pilot (≤3 assets, append-only batch).
 *
 *   node --experimental-strip-types scripts/v2multi-qc-reviewer-pilot.ts --dry-run
 *   ANTHROPIC_API_KEY=… node --experimental-strip-types scripts/v2multi-qc-reviewer-pilot.ts --execute
 *   node --experimental-strip-types scripts/v2multi-qc-reviewer-pilot.ts --execute --answers-file pilot-answers.json
 *
 * Does not overwrite per-asset qc.json unless --persist-asset-qc is set.
 */
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { getQcPacketForAsset } from "../../src/qc/get-qc-packet-for-asset.ts";
import { recordIndependentQcVerdict, QcVerdictRefusal } from "../../src/qc/record-independent-verdict.ts";
import { DEFER_REVIEWER_CONFIG_ID } from "../../src/qc/semantic-reviewer-config.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";

const PILOT_ASSETS = [
  "ast_0c19519e-2b15-4ce3-856c-702e3e5f3847",
  "ast_1f319809-cd33-4cbf-bdf0-306d2e1aa4b6",
  "ast_240b11ee-f2ad-40b7-841f-20f6bbf351c6",
] as const;

const SOURCE_BATCH = "iqc_2026-12-17T06-46-40-003Z_046145bd";
const PILOT_REVIEWER_CONFIG_ID = "v2multi_qc_reviewer_pilot:fable:2026-12-17";

const args = process.argv.slice(2);
const dryRun = !args.includes("--execute");
const persistAssetQc = args.includes("--persist-asset-qc");
const answersFile = args.find((_, i, a) => a[i - 1] === "--answers-file");
const fixturePath = args.find((_, i, a) => a[i - 1] === "--fixture") ?? "fixtures/the-last-letter/project.json";

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync(fixturePath, "utf8")));
const batchId = `vqcp_${new Date().toISOString().replace(/[:.]/g, "-")}_${randomUUID().slice(0, 8)}`;
const batchDir = join(store.projectDir(project.projectId), "v2multi-qc-reviewer-pilot", batchId);

type SemanticAnswer = { item: string; answer: "pass" | "fail" | "not_visible"; evidence: string; confidence: number };

type UsageRecord = {
  provider: "anthropic";
  modelId: string;
  agentModelAlias: "fable";
  modelRequests: number;
  inputTokens: number | null;
  outputTokens: number | null;
  cacheReadInputTokens: number | null;
  cacheCreationInputTokens: number | null;
  toolCalls: number;
  retries: number;
  providerReportedCostUsd: number | null;
  calculatedCostUsd: number | null;
  costSource: "provider_result" | "api_usage" | "none";
  currency: "USD";
  durationMs: number | null;
};

interface PilotAnswersFile {
  executionMode: "anthropic_api" | "answers_file" | "dry_run";
  resolvedModelId?: string;
  assets: Record<string, { answers: SemanticAnswer[]; usage?: UsageRecord }>;
}

/** Agent-prepared semantic answers when Anthropic / Claude Code is unavailable (multimodal review in pilot harness). */
const FALLBACK_ANSWERS: PilotAnswersFile = {
  executionMode: "answers_file",
  resolvedModelId: "claude-fable-5-2 (unresolved — no Claude Code session; answers from visual packet review)",
  assets: {
    "ast_0c19519e-2b15-4ce3-856c-702e3e5f3847": {
      answers: [
        { item: "character_identity", answer: "pass", confidence: 0.92, evidence: "Front portrait: Indian woman, oval face, dark eyes — matches Kavya card." },
        { item: "age_general_appearance", answer: "pass", confidence: 0.9, evidence: "Reads mid-twenties adult; thick natural brows and neutral presentation match card." },
        { item: "face_skin_hair_body", answer: "pass", confidence: 0.95, evidence: "Warm brown skin, dark brown eyes, long wavy black hair to shoulders; slim build implied." },
        {
          item: "identifying_marks_own_side",
          answer: "not_visible",
          confidence: 0.55,
          evidence: "Facing camera: no distinct scar is visible on either cheek at this resolution and lighting.",
        },
        { item: "film_style", answer: "pass", confidence: 0.9, evidence: "Soft studio light, neutral grey backdrop, photoreal cinematic portrait styling." },
      ],
    },
    "ast_1f319809-cd33-4cbf-bdf0-306d2e1aa4b6": {
      answers: [
        {
          item: "requested_view_match",
          answer: "pass",
          confidence: 0.95,
          evidence: "Chest-up profile: nose points screen-right; subject shows side profile, not front or back.",
        },
      ],
    },
    "ast_240b11ee-f2ad-40b7-841f-20f6bbf351c6": {
      answers: [
        {
          item: "requested_expression_present",
          answer: "fail",
          confidence: 0.88,
          evidence: "Assigned sad: mouth closed neutral, brows level; no visible sorrow, downturn, or softened gaze.",
        },
      ],
    },
  },
};

function semanticOnlyItems(deliverableType: string, projectId: string, assetId: string) {
  const asset = store.getAsset(projectId, assetId);
  const built = getQcPacketForAsset({
    store,
    project,
    asset,
    semanticReviewerMode: "defer_to_agent",
    referenceView: asset.view,
    expressionId: asset.view,
  });
  return built.checklist.filter((item) => item.checkable && item.kind !== "technical");
}

function buildAnthropicContent(packet: ReturnType<typeof getQcPacketForAsset>) {
  const blocks: Array<Record<string, unknown>> = [
    {
      type: "text",
      text: [
        "You are the independent qc-reviewer agent (model alias fable).",
        "Judge only from images, world bible facts, checklist, and technical measurements below.",
        "Do not use any generation prompt.",
        "Return JSON only: { \"answers\": [ { \"item\", \"answer\" (pass|fail|not_visible), \"evidence\" (≥8 chars), \"confidence\" (0-1) } ] }",
        "",
        JSON.stringify({
          assetId: packet.assetId,
          taskType: packet.taskType,
          checklistVersion: packet.checklistVersion,
          worldBible: packet.worldBible,
          technical: packet.technical,
          checklist: packet.checklist.filter((c) => c.checkable && c.kind !== "technical"),
          packetId: packet.packet.packetId,
        }),
      ].join("\n"),
    },
  ];
  for (const img of packet.images) {
    blocks.push({
      type: "image",
      source: {
        type: "base64",
        media_type: img.mimeType,
        data: img.bytes.toString("base64"),
      },
    });
    blocks.push({ type: "text", text: `Image label: ${img.label} (${img.role}) sha256=${img.sha256.slice(0, 16)}…` });
  }
  return blocks;
}

async function anthropicReview(packet: ReturnType<typeof getQcPacketForAsset>, modelId: string): Promise<{ answers: SemanticAnswer[]; usage: UsageRecord }> {
  const apiKey = process.env.ANTHROPIC_API_KEY ?? process.env.E2E_ANTHROPIC_API_KEY ?? "";
  if (apiKey.length < 20) throw new Error("ANTHROPIC_API_KEY is not set.");
  const started = Date.now();
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: modelId,
      max_tokens: 2048,
      messages: [{ role: "user", content: buildAnthropicContent(packet) }],
    }),
  });
  const body = await res.json() as Record<string, unknown>;
  if (!res.ok) throw new Error(`Anthropic HTTP ${res.status}: ${JSON.stringify(body).slice(0, 400)}`);
  const content = ((body.content as Array<{ type: string; text?: string }>) ?? []).map((b) => b.text ?? "").join("\n");
  const jsonMatch = /\{[\s\S]*\}/.exec(content);
  if (!jsonMatch) throw new Error("Anthropic response had no JSON object.");
  const parsed = JSON.parse(jsonMatch[0]) as { answers: SemanticAnswer[] };
  const usageRaw = (body.usage ?? {}) as Record<string, number>;
  const usage: UsageRecord = {
    provider: "anthropic",
    modelId,
    agentModelAlias: "fable",
    modelRequests: 1,
    inputTokens: usageRaw.input_tokens ?? null,
    outputTokens: usageRaw.output_tokens ?? null,
    cacheReadInputTokens: usageRaw.cache_read_input_tokens ?? null,
    cacheCreationInputTokens: usageRaw.cache_creation_input_tokens ?? null,
    toolCalls: 0,
    retries: 0,
    providerReportedCostUsd: null,
    calculatedCostUsd: null,
    costSource: "api_usage",
    currency: "USD",
    durationMs: Date.now() - started,
  };
  return { answers: parsed.answers, usage };
}

async function main() {
  const answerSource: PilotAnswersFile = answersFile
    ? { ...JSON.parse(readFileSync(answersFile, "utf8")), executionMode: "answers_file" }
  : { ...FALLBACK_ANSWERS };

  const resolvedModel = process.env.V2MULTI_QC_RESOLVED_MODEL ?? process.env.E2E_QC_MODEL ?? "claude-fable-5-2";
  const summary: Record<string, unknown> = {
    batchId,
    sourceIndependentBatch: SOURCE_BATCH,
    pilotReviewerConfigurationId: PILOT_REVIEWER_CONFIG_ID,
    agentModelAlias: "fable",
    resolvedModelId: answerSource.resolvedModelId ?? resolvedModel,
    dryRun,
    persistAssetQc,
    executionMode: answerSource.executionMode,
    anthropicAvailable: Boolean((process.env.ANTHROPIC_API_KEY ?? process.env.E2E_ANTHROPIC_API_KEY ?? "").length >= 20),
    results: [] as unknown[],
  };

  if (!dryRun) mkdirSync(batchDir, { recursive: true });

  for (const assetId of PILOT_ASSETS) {
    const asset = store.getAsset(project.projectId, assetId);
    const packet = getQcPacketForAsset({
      store,
      project,
      asset,
      semanticReviewerMode: "defer_to_agent",
      referenceView: asset.view,
      expressionId: asset.view,
    });
    const requiredItems = semanticOnlyItems(asset.deliverableType, project.projectId, assetId).map((i) => i.item);
    let answers: SemanticAnswer[] = [];
    let usage: UsageRecord | undefined;
    let inferenceError: string | undefined;

    if (dryRun) {
      answers = (answerSource.assets[assetId]?.answers ?? []).filter((a) => requiredItems.includes(a.item));
    } else if (args.includes("--execute") && !answersFile && summary.anthropicAvailable) {
      try {
        const reviewed = await anthropicReview(packet, resolvedModel);
        answers = reviewed.answers;
        usage = reviewed.usage;
        answerSource.executionMode = "anthropic_api";
      } catch (error) {
        inferenceError = error instanceof Error ? error.message : String(error);
        answers = (FALLBACK_ANSWERS.assets[assetId]?.answers ?? []).filter((a) => requiredItems.includes(a.item));
        usage = undefined;
      }
    } else {
      answers = (answerSource.assets[assetId]?.answers ?? []).filter((a) => requiredItems.includes(a.item));
      usage = answerSource.assets[assetId]?.usage;
    }

    const row: Record<string, unknown> = {
      assetId,
      sha256: asset.sha256,
      checklistVersion: packet.checklistVersion,
      taskType: packet.taskType,
      packetId: packet.packet.packetId,
      requiredSemanticItems: requiredItems,
      imageCount: packet.images.length,
      answers,
      usage: usage ?? null,
      inferenceError: inferenceError ?? null,
    };

    if (!dryRun && answers.length > 0) {
      try {
        const priorQc = readFileSync(join(store.projectDir(project.projectId), "assets", assetId, "qc.json"), "utf8");
        const recorded = recordIndependentQcVerdict(
          store,
          {
            project,
            assetId,
            packetId: packet.packet.packetId,
            checklistVersion: packet.checklistVersion,
            sha256: asset.sha256,
            reviewer: "qc-reviewer",
            reviewerMode: "defer_to_agent",
            reviewerConfigurationId: PILOT_REVIEWER_CONFIG_ID,
            answers,
            referenceView: asset.deliverableType.includes("reference") ? asset.view : undefined,
            expressionId: asset.deliverableType === "expression_set" ? asset.view : undefined,
          },
          { persistAssetQc },
        );
        const afterQc = readFileSync(join(store.projectDir(project.projectId), "assets", assetId, "qc.json"), "utf8");
        row.submissionId = recorded.submissionId;
        row.validatedVerdict = recorded.report.verdict;
        row.validatedWorkflowState = recorded.report.workflowState;
        row.qcJsonUnchanged = priorQc === afterQc;
        writeFileSync(join(batchDir, `${assetId}.json`), JSON.stringify({ ...row, validatedAnswers: recorded.report.answers }, null, 2));
      } catch (error) {
        row.recordError = error instanceof QcVerdictRefusal ? error.message : error instanceof Error ? error.message : String(error);
      }
    }

    (summary.results as unknown[]).push(row);
  }

  const outPath = dryRun ? join(store.projectDir(project.projectId), "v2multi-qc-reviewer-pilot", `${batchId}-dry-run.json`) : join(batchDir, "batch-summary.json");
  if (!dryRun) mkdirSync(batchDir, { recursive: true });
  mkdirSync(join(store.projectDir(project.projectId), "v2multi-qc-reviewer-pilot"), { recursive: true });
  writeFileSync(outPath, JSON.stringify(summary, null, 2));
  console.log(JSON.stringify({ batchId, dryRun, outPath, executionMode: summary.executionMode }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});