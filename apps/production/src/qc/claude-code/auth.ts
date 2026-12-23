/**
 * Claude Code child-session authentication (v2multi-compatible, EROS names).
 * Does not log secrets.
 */

export type ClaudeAuthMode = "api-key" | "login";

const AUTH_HELP =
  "api-key: set EROS_ANTHROPIC_API_KEY (Claude Code --bare). login: EROS_CLAUDE_AUTH=login uses this machine's Claude sign-in (no --bare).";

/** Names copied from parent env into an isolated child (v2multi ENV_ALLOW parity). */
export const ENV_ALLOW = [
  "PATH", "PATHEXT", "SYSTEMROOT", "SYSTEMDRIVE", "WINDIR", "COMSPEC", "TEMP", "TMP", "TMPDIR", "USERPROFILE",
  "HOMEDRIVE", "HOMEPATH", "HOME", "APPDATA", "LOCALAPPDATA", "PROGRAMDATA", "PROGRAMFILES", "USERNAME", "USER",
  "LOGNAME", "SHELL", "LANG", "LC_ALL", "LC_CTYPE", "TZ", "TERM", "OS", "PROCESSOR_ARCHITECTURE", "NUMBER_OF_PROCESSORS",
  "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "NODE_EXTRA_CA_CERTS",
];

export function resolveClaudeAuthMode(env: NodeJS.ProcessEnv = process.env): ClaudeAuthMode {
  const mode = (env.EROS_CLAUDE_AUTH ?? env.E2E_CLAUDE_AUTH ?? "api-key").trim().toLowerCase();
  if (mode === "login") return "login";
  if (mode !== "api-key") throw new Error(`EROS_CLAUDE_AUTH must be "api-key" or "login". ${AUTH_HELP}`);
  return "api-key";
}

export function resolveAnthropicApiKey(env: NodeJS.ProcessEnv = process.env): string | null {
  const key = (env.EROS_ANTHROPIC_API_KEY ?? env.E2E_ANTHROPIC_API_KEY ?? env.ANTHROPIC_API_KEY ?? "").trim();
  return key.length >= 20 ? key : null;
}

export function authModeFromEnv(env: NodeJS.ProcessEnv = process.env): { auth: ClaudeAuthMode; apiKey: string | null } {
  const auth = resolveClaudeAuthMode(env);
  if (auth === "login") return { auth, apiKey: null };
  const apiKey = resolveAnthropicApiKey(env);
  if (!apiKey) throw new Error(`No Anthropic API key for Claude Code child sessions. ${AUTH_HELP}`);
  return { auth, apiKey };
}

export interface ClaudeAuthStatus {
  cliBin: string;
  authMode: ClaudeAuthMode;
  apiKeyConfigured: boolean;
  loginMode: boolean;
  canStartChild: boolean;
  blocker: string | null;
}

export function inspectClaudeAuth(env: NodeJS.ProcessEnv = process.env): ClaudeAuthStatus {
  const cliBin = (env.EROS_CLAUDE_BIN ?? env.E2E_CLAUDE_BIN ?? "claude").trim() || "claude";
  let authMode: ClaudeAuthMode = "api-key";
  let blocker: string | null = null;
  try {
    authMode = resolveClaudeAuthMode(env);
  } catch (error) {
    blocker = error instanceof Error ? error.message : String(error);
  }
  const apiKeyConfigured = Boolean(resolveAnthropicApiKey(env));
  const loginMode = authMode === "login";
  if (!blocker && authMode === "api-key" && !apiKeyConfigured) {
    blocker = `api-key mode requires EROS_ANTHROPIC_API_KEY. ${AUTH_HELP}`;
  }
  return {
    cliBin,
    authMode,
    apiKeyConfigured,
    loginMode,
    canStartChild: !blocker,
    blocker,
  };
}

/** Child environment: allowlisted parent vars + Eros MCP + Anthropic key when applicable. */
export function childEnv(
  parent: NodeJS.ProcessEnv,
  set: { mcpUrl: string; mcpToken: string; auth: ClaudeAuthMode; apiKey?: string | null; configDir?: string | null },
): NodeJS.ProcessEnv {
  const allow = new Set(ENV_ALLOW);
  const out: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(parent)) {
    if (v !== undefined && allow.has(k.toUpperCase())) out[k] = v;
  }
  out.EROS_MCP_URL = set.mcpUrl;
  out.EROS_TOKEN = set.mcpToken;
  out.DISABLE_AUTOUPDATER = "1";
  out.DISABLE_TELEMETRY = "1";
  out.DISABLE_ERROR_REPORTING = "1";
  if (set.auth === "api-key") {
    if (!set.apiKey) throw new Error("api-key auth requires apiKey.");
    out.ANTHROPIC_API_KEY = set.apiKey;
    if (set.configDir) out.CLAUDE_CONFIG_DIR = set.configDir;
  }
  return out;
}