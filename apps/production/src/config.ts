import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { discoverRepoRoot, normalizeWorkingOutputRoot } from "./paths.ts";
import { imageSizeSchema, type ImageSize } from "./schemas.ts";

export type AuthMode = "api_key" | "vertex";

export interface PipelineConfig {
  model: string;
  authMode: AuthMode;
  apiKey?: string;
  apiBase: string;
  apiVersion: string;
  imageSize: ImageSize;
  timeoutMs: number;
  allowPaid: boolean;
  maxCalls: number;
  estimateUsd: number;
  outputRoot: string;
  projectBudgetUsd: string;
  maxPerCallUsd: string | null;
  visionQcMode: "local" | "gemini";
  /** When false, Gemini vision QC cannot run even if visionQcMode is gemini. */
  allowPaidVisionQc: boolean;
  visionModel: string;
  developmentMode: boolean;
  devMaxCalls: number;
  devBudgetUsd: string;
}

export interface BudgetPolicy {
  totalUsd: string;
  maxCalls: number;
  maxPerCallUsd: string | null;
}

/** Ledger caps: explicit development project policy when EROS_DEVELOPMENT_MODE is enabled. */
export function ledgerPolicy(config: PipelineConfig, projectId: string): BudgetPolicy {
  const fullLookDev = process.env.EROS_FULL_LOOKDEV === "1" || process.env.EROS_PRJ_1147_FULL_LOOKDEV === "1" || process.env.EROS_FULL_LOOKDEV_UNCAPPED === "1";
  // Development look-dev run, any project (no budget cap for now; every call is still costed in the ledger).
  if (fullLookDev) {
    const totalUsd = (process.env.EROS_LOOKDEV_BUDGET_USD ?? process.env.EROS_PRJ_1147_BUDGET_USD)?.trim() || "500.00000000";
    const maxCalls = Number(process.env.EROS_LOOKDEV_MAX_CALLS ?? process.env.EROS_PRJ_1147_MAX_CALLS ?? 2500);
    return { totalUsd, maxCalls, maxPerCallUsd: config.maxPerCallUsd };
  }
  // Development mode applies to every project (it used to name two projects).
  if (config.developmentMode) {
    return { totalUsd: config.devBudgetUsd, maxCalls: config.devMaxCalls, maxPerCallUsd: config.maxPerCallUsd };
  }
  return { totalUsd: config.projectBudgetUsd, maxCalls: config.maxCalls, maxPerCallUsd: config.maxPerCallUsd };
}

const MODEL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;

export function loadDotEnv(path = ".env"): Record<string, string> {
  if (!existsSync(path)) return {};
  const out: Record<string, string> = {};
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

export function loadConfig(
  env: NodeJS.ProcessEnv = process.env,
  dotenv: Record<string, string> = loadDotEnv(join(discoverRepoRoot(env), ".env")),
): PipelineConfig {
  const read = (name: string) => env[name] ?? dotenv[name];
  const model = read("NANO_BANANA_MODEL")?.trim() || "gemini-nano-banana-3";
  if (!MODEL_PATTERN.test(model)) {
    throw new Error(`NANO_BANANA_MODEL is not a usable model id: ${model}`);
  }
  const authRaw = (read("NANO_BANANA_AUTH_MODE")?.trim() || "api_key") as AuthMode;
  if (authRaw !== "api_key" && authRaw !== "vertex") {
    throw new Error("NANO_BANANA_AUTH_MODE must be api_key or vertex.");
  }
  const imageSize = imageSizeSchema.parse(read("NANO_BANANA_IMAGE_SIZE")?.trim() || "1K");
  const timeoutMs = Number(read("NANO_BANANA_TIMEOUT_MS") ?? 180_000);
  const maxCalls = Number(read("NANO_BANANA_MAX_CALLS") ?? 3);
  const estimateUsd = Number(read("NANO_BANANA_ESTIMATE_USD") ?? 0.08);
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1_000) throw new Error("NANO_BANANA_TIMEOUT_MS is invalid.");
  if (!Number.isInteger(maxCalls) || maxCalls < 0) throw new Error("NANO_BANANA_MAX_CALLS is invalid.");
  return {
    model,
    authMode: authRaw,
    apiKey: read("NANO_BANANA_API_KEY")?.trim() || read("GEMINI_API_KEY")?.trim() || undefined,
    apiBase: (read("NANO_BANANA_API_BASE")?.trim() || "https://generativelanguage.googleapis.com").replace(/\/+$/, ""),
    apiVersion: read("NANO_BANANA_API_VERSION")?.trim() || "v1beta",
    imageSize,
    timeoutMs: imageSize === "8K" ? Math.max(timeoutMs, 300_000) : timeoutMs,
    allowPaid: read("NANO_BANANA_ALLOW_PAID") === "true",
    maxCalls,
    estimateUsd,
    outputRoot: normalizeWorkingOutputRoot(discoverRepoRoot(env), read("EROS_OUTPUT_ROOT")),
    projectBudgetUsd: read("EROS_PROJECT_BUDGET_USD")?.trim() || "5.00000000",
    maxPerCallUsd: read("EROS_MAX_USD_PER_CALL")?.trim() || null,
    visionQcMode: read("EROS_VISION_QC")?.trim() === "gemini" ? "gemini" : "local",
    allowPaidVisionQc: read("EROS_ALLOW_PAID_VISION_QC")?.trim() === "true",
    visionModel: read("EROS_VISION_QC_MODEL")?.trim() || "gemini-3.1-pro-preview",
    developmentMode: read("EROS_DEVELOPMENT_MODE") === "true",
    devMaxCalls: Number(read("EROS_DEV_MAX_CALLS") ?? 200),
    devBudgetUsd: read("EROS_DEV_BUDGET_USD")?.trim() || "50.00000000",
  };
}
