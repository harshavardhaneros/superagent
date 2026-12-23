import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { StringDecoder } from "node:string_decoder";
import type { ProjectFixture } from "../../schemas.ts";
import type { FileAssetStore } from "../../storage/fs-store.ts";
import { startEphemeralQcMcpHttp } from "../../mcp/ephemeral-qc-mcp-http.ts";
import { readCachedQcEvaluation } from "../qc-evaluation-cache.ts";
import { authModeFromEnv, childEnv, inspectClaudeAuth } from "./auth.ts";
import { assertOpusResolvedModel, requestedOpusModel, semanticReviewerConfigurationId } from "./opus-model.ts";
import { ClaudeStreamParser } from "./stream-outcome.ts";
import { claudeQcArgs, prepareQcSessionDir } from "./session-profile.ts";
import { type QcBudgetReservationLedger, qcReviewReserveUsd } from "./qc-budget-reservation.ts";

export const PILOT_BUDGET_USD = 2;

export interface RunOpusImageQcResult {
  ok: boolean;
  blocker?: string;
  assetId: string;
  usage: ReturnType<ClaudeStreamParser["outcome"]>["usage"];
  mcpTools: string[];
  logPath: string;
  resolvedModel: string | null;
}

export interface RunOpusImageQcOptions {
  store: FileAssetStore;
  project: ProjectFixture;
  assetId: string;
  persistAssetQc?: boolean;
  budgetUsd?: number;
  spentUsd?: () => number;
  addSpend?: (usd: number) => void;
  /** When set, reserves estimate before spawn and reconciles on completion (atomic cap). */
  budgetLedger?: QcBudgetReservationLedger;
  reviewReserveUsd?: number;
  /** Append-only re-QC: always run Claude even when a stored evaluation exists. */
  skipCache?: boolean;
}

export function assertClaudeCodeReady(env: NodeJS.ProcessEnv = process.env): { bin: string; requestedModel: string } {
  const status = inspectClaudeAuth(env);
  if (!status.canStartChild) throw new Error(status.blocker ?? "Claude Code authentication is not configured.");
  const bin = status.cliBin;
  const ver = spawnSync(bin, ["--version"], { encoding: "utf8", timeout: 30_000 });
  if (ver.error || ver.status !== 0) {
    throw new Error(`Claude Code CLI not runnable (${bin}). Install Claude Code or set EROS_CLAUDE_BIN.`);
  }
  const requestedModel = requestedOpusModel(env);
  return { bin, requestedModel };
}

export async function runOpusImageQc(options: RunOpusImageQcOptions): Promise<RunOpusImageQcResult> {
  const env = process.env;
  const { bin, requestedModel } = assertClaudeCodeReady(env);
  const { auth, apiKey } = authModeFromEnv(env);
  const configId = semanticReviewerConfigurationId(requestedModel);
  const asset = options.store.getAsset(options.project.projectId, options.assetId);
  const cached = options.skipCache ? null : readCachedQcEvaluation({
    projectDir: options.store.projectDir(options.project.projectId),
    asset,
    reviewerConfigurationId: configId,
  });
  if (cached?.evaluation.semanticAvailable) {
    return {
      ok: true,
      assetId: asset.assetId,
      blocker: "cached_complete",
      usage: {
        provider: "anthropic",
        authenticationMethod: auth,
        agentModelAlias: "qc-reviewer",
        resolvedModelId: requestedModel,
        apiKeySource: null,
        modelRequests: 0,
        inputTokens: null,
        outputTokens: null,
        cacheReadInputTokens: null,
        cacheCreationInputTokens: null,
        toolCalls: 0,
        retries: 0,
        numTurns: 0,
        providerReportedCostUsd: 0,
        costSource: "none",
        currency: "USD",
        durationMs: 0,
        isError: false,
      },
      mcpTools: [],
      logPath: "",
      resolvedModel: requestedModel,
    };
  }

  const envBudget = process.env.EROS_CLAUDE_QC_BUDGET_USD;
  const budget = options.budgetUsd
    ?? (envBudget && Number.isFinite(Number(envBudget)) ? Number(envBudget) : PILOT_BUDGET_USD);
  const spent = options.spentUsd?.() ?? 0;
  const reserveUsd = options.reviewReserveUsd ?? qcReviewReserveUsd(env);
  let budgetHold: { release: () => void; reconcile: (actualUsd: number) => void } | null = null;
  if (options.budgetLedger) {
    const hold = await options.budgetLedger.reserve(reserveUsd);
    if (!hold.ok) {
      return {
        ok: false,
        blocker: hold.reason,
        assetId: asset.assetId,
        usage: {
          provider: "anthropic",
          authenticationMethod: auth,
          agentModelAlias: "qc-reviewer",
          resolvedModelId: null,
          apiKeySource: null,
          modelRequests: 0,
          inputTokens: null,
          outputTokens: null,
          cacheReadInputTokens: null,
          cacheCreationInputTokens: null,
          toolCalls: 0,
          retries: 0,
          numTurns: null,
          providerReportedCostUsd: null,
          costSource: "none",
          currency: "USD",
          durationMs: null,
          isError: true,
        },
        mcpTools: [],
        logPath: "",
        resolvedModel: null,
      };
    }
    budgetHold = { release: hold.release, reconcile: hold.reconcile };
  } else if (spent + reserveUsd > budget + 1e-9) {
    return {
      ok: false,
      blocker: `Pilot budget USD ${budget} insufficient for next review (spent ${spent.toFixed(4)}, reserve ${reserveUsd.toFixed(4)}).`,
      assetId: asset.assetId,
      usage: {
        provider: "anthropic",
        authenticationMethod: auth,
        agentModelAlias: "qc-reviewer",
        resolvedModelId: null,
        apiKeySource: null,
        modelRequests: 0,
        inputTokens: null,
        outputTokens: null,
        cacheReadInputTokens: null,
        cacheCreationInputTokens: null,
        toolCalls: 0,
        retries: 0,
        numTurns: null,
        providerReportedCostUsd: null,
        costSource: "none",
        currency: "USD",
        durationMs: null,
        isError: true,
      },
      mcpTools: [],
      logPath: "",
      resolvedModel: null,
    };
  } else if (spent >= budget) {
    return {
      ok: false,
      blocker: `Pilot budget USD ${budget} already spent.`,
      assetId: asset.assetId,
      usage: {
        provider: "anthropic",
        authenticationMethod: auth,
        agentModelAlias: "qc-reviewer",
        resolvedModelId: null,
        apiKeySource: null,
        modelRequests: 0,
        inputTokens: null,
        outputTokens: null,
        cacheReadInputTokens: null,
        cacheCreationInputTokens: null,
        toolCalls: 0,
        retries: 0,
        numTurns: null,
        providerReportedCostUsd: null,
        costSource: "none",
        currency: "USD",
        durationMs: null,
        isError: true,
      },
      mcpTools: [],
      logPath: "",
      resolvedModel: null,
    };
  }

  const scratch = mkdtempSync(join(tmpdir(), "eros-qc-claude-"));
  let mcp: Awaited<ReturnType<typeof startEphemeralQcMcpHttp>> | null = null;
  try {
    const files = prepareQcSessionDir(scratch, requestedModel);
    mcp = await startEphemeralQcMcpHttp({
      store: options.store,
      project: options.project,
      reviewerMode: "claude_code_opus",
      reviewerConfigurationId: configId,
      resolvedModel: requestedModel,
      persistAssetQc: options.persistAssetQc !== false,
      allowStaleLineage: options.persistAssetQc === false,
      answerDrafts: new Map(),
      packetImagesByTarget: new Map(),
    });

    const prompt = JSON.stringify({
      project_id: options.project.projectId,
      level: "image_asset",
      target_id: asset.assetId,
    });

    const args = claudeQcArgs({ prompt, files, auth, opusModel: requestedModel });
    const childEnvironment = childEnv(env, {
      mcpUrl: mcp.url,
      mcpToken: mcp.token,
      auth,
      apiKey,
      configDir: files.configDir,
    });
    const logPath = join(scratch, "stream.jsonl");
    const parser = new ClaudeStreamParser(auth, requestedModel);

    const exit = await new Promise<{ code: number | null }>((resolve) => {
      const child = spawn(bin, args, { env: childEnvironment, cwd: files.cwd, stdio: ["ignore", "pipe", "pipe"] });
      const dec = new StringDecoder("utf8");
      child.stdout?.on("data", (chunk: Buffer) => {
        const text = dec.write(chunk);
        for (const line of text.split("\n")) {
          if (line.trim()) {
            writeFileSync(logPath, `${line}\n`, { flag: "a" });
            parser.line(line);
          }
        }
      });
      child.stderr?.on("data", () => { /* never log secrets */ });
      child.on("close", (code) => resolve({ code }));
    });

    const toolCalls = mcp.toolCalls();
    const verdictRecorded = mcp.verdictRecorded();
    await mcp.close();
    mcp = null;
    const outcome = parser.outcome();
    if (outcome.usage.resolvedModelId) {
      assertOpusResolvedModel(outcome.usage.resolvedModelId, requestedModel);
    } else if (outcome.init) {
      throw new Error(`Claude Code init did not report a resolved model (requested ${requestedModel}).`);
    }
    const billed =
      outcome.usage.providerReportedCostUsd !== null && Number.isFinite(outcome.usage.providerReportedCostUsd)
        ? outcome.usage.providerReportedCostUsd
        : reserveUsd;
    if (budgetHold) budgetHold.reconcile(billed);
    if (outcome.usage.providerReportedCostUsd !== null) {
      options.addSpend?.(outcome.usage.providerReportedCostUsd);
    }
    // Per-image QC cost, append-only, next to the generation ledger (generation + QC = image total).
    try {
      writeFileSync(
        join(options.store.projectDir(options.project.projectId), "qc-cost-ledger.jsonl"),
        `${JSON.stringify({
          at: new Date().toISOString(),
          assetId: asset.assetId,
          deliverableType: asset.deliverableType,
          entityCode: asset.entityCode,
          view: asset.view,
          model: outcome.usage.resolvedModelId ?? requestedModel,
          usd: billed,
          costSource: outcome.usage.providerReportedCostUsd !== null ? "provider_reported" : "reserve_estimate",
          inputTokens: outcome.usage.inputTokens,
          outputTokens: outcome.usage.outputTokens,
          cacheReadInputTokens: outcome.usage.cacheReadInputTokens,
          cacheCreationInputTokens: outcome.usage.cacheCreationInputTokens,
          durationMs: outcome.usage.durationMs,
        })}\n`,
        { flag: "a" },
      );
    } catch {
      // cost logging must never break QC
    }

    const ok = exit.code === 0 && outcome.result && !outcome.usage.isError
      && toolCalls.includes("get_qc_packet")
      && verdictRecorded;

    return {
      ok,
      blocker: ok ? undefined : `Session ended code=${exit.code} result=${outcome.result} error=${outcome.usage.isError}`,
      assetId: asset.assetId,
      usage: outcome.usage,
      mcpTools: toolCalls,
      logPath,
      resolvedModel: outcome.usage.resolvedModelId,
    };
  } catch (error) {
    budgetHold?.release();
    throw error;
  } finally {
    if (mcp) await mcp.close();
  }
}