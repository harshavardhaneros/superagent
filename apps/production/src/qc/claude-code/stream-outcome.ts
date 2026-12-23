/**
 * Parse Claude Code stream-json lines (subset of v2multi stream-log.ts).
 */

export interface ClaudeSessionUsage {
  provider: "anthropic";
  authenticationMethod: "api-key" | "login";
  agentModelAlias: string;
  resolvedModelId: string | null;
  apiKeySource: string | null;
  modelRequests: number;
  inputTokens: number | null;
  outputTokens: number | null;
  cacheReadInputTokens: number | null;
  cacheCreationInputTokens: number | null;
  toolCalls: number;
  retries: number;
  numTurns: number | null;
  providerReportedCostUsd: number | null;
  costSource: "claude_code_total_cost_usd" | "assistant_usage" | "none";
  currency: "USD";
  durationMs: number | null;
  isError: boolean;
}

export interface ClaudeSessionOutcome {
  init: boolean;
  result: boolean;
  usage: ClaudeSessionUsage;
  refusalMessages: string[];
  rawResultSubtype: string | null;
}

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function str(v: unknown, max = 200): string | null {
  return typeof v === "string" ? v.slice(0, max) : null;
}

export function emptyClaudeUsage(auth: "api-key" | "login", requestedModel: string): ClaudeSessionUsage {
  return {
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
  };
}

export class ClaudeStreamParser {
  private readonly auth: "api-key" | "login";
  private readonly requestedModel: string;
  private toolCalls = 0;
  private inputTokens = 0;
  private outputTokens = 0;
  private cacheRead = 0;
  private cacheCreate = 0;
  private hasUsage = false;
  private resolvedModel: string | null = null;
  private apiKeySource: string | null = null;
  private numTurns: number | null = null;
  private costUsd: number | null = null;
  private durationMs: number | null = null;
  private isError = true;
  private init = false;
  private result = false;
  private resultSubtype: string | null = null;
  private refusals: string[] = [];

  constructor(auth: "api-key" | "login", requestedModel: string) {
    this.auth = auth;
    this.requestedModel = requestedModel;
  }

  line(raw: string): void {
    const text = raw.trim();
    if (!text.startsWith("{")) return;
    let ev: Record<string, unknown>;
    try {
      ev = JSON.parse(text) as Record<string, unknown>;
    } catch {
      return;
    }
  switch (ev.type) {
      case "system":
        if (ev.subtype === "init") {
          this.init = true;
          this.resolvedModel = str(ev.model, 120);
          this.apiKeySource = str(ev.apiKeySource, 80);
        }
        break;
      case "assistant": {
        const msg = ev.message as Record<string, unknown> | undefined;
        const usage = msg?.usage as Record<string, number> | undefined;
        if (usage) {
          this.hasUsage = true;
          this.inputTokens += usage.input_tokens ?? 0;
          this.outputTokens += usage.output_tokens ?? 0;
          this.cacheRead += usage.cache_read_input_tokens ?? 0;
          this.cacheCreate += usage.cache_creation_input_tokens ?? 0;
        }
        const content = msg?.content;
        if (Array.isArray(content)) {
          for (const block of content) {
            const b = block as Record<string, unknown>;
            if (b.type === "tool_use") this.toolCalls++;
          }
        }
        break;
      }
      case "result":
        this.result = true;
        this.resultSubtype = str(ev.subtype, 60);
        this.isError = ev.is_error === true || ev.subtype !== "success";
        this.numTurns = num(ev.num_turns);
        this.costUsd = num(ev.total_cost_usd);
        this.durationMs = num(ev.duration_ms);
        break;
      default:
        break;
    }
  }

  outcome(): ClaudeSessionOutcome {
    const costSource = this.costUsd !== null
      ? "claude_code_total_cost_usd" as const
      : this.hasUsage
        ? "assistant_usage" as const
        : "none" as const;
    return {
      init: this.init,
      result: this.result,
      refusalMessages: this.refusals,
      rawResultSubtype: this.resultSubtype,
      usage: {
        provider: "anthropic",
        authenticationMethod: this.auth,
        agentModelAlias: "qc-reviewer",
        resolvedModelId: this.resolvedModel,
        apiKeySource: this.apiKeySource,
        modelRequests: this.numTurns ?? (this.result ? 1 : 0),
        inputTokens: this.hasUsage ? this.inputTokens : null,
        outputTokens: this.hasUsage ? this.outputTokens : null,
        cacheReadInputTokens: this.hasUsage ? this.cacheRead : null,
        cacheCreationInputTokens: this.hasUsage ? this.cacheCreate : null,
        toolCalls: this.toolCalls,
        retries: 0,
        numTurns: this.numTurns,
        providerReportedCostUsd: this.costUsd,
        costSource,
        currency: "USD",
        durationMs: this.durationMs,
        isError: this.isError,
      },
    };
  }
}