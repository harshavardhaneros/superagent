import assert from "node:assert/strict";
import test from "node:test";
import { authModeFromEnv, childEnv, inspectClaudeAuth, resolveClaudeAuthMode } from "../../src/qc/claude-code/auth.ts";

test("auth mode defaults to api-key and requires a key", () => {
  assert.equal(resolveClaudeAuthMode({ EROS_CLAUDE_AUTH: "api-key" }), "api-key");
  assert.throws(() => authModeFromEnv({ EROS_CLAUDE_AUTH: "api-key" }));
});

test("login mode does not require API key in env check", () => {
  const m = authModeFromEnv({ EROS_CLAUDE_AUTH: "login" });
  assert.equal(m.auth, "login");
  assert.equal(m.apiKey, null);
});

test("login child env does not inject ANTHROPIC_API_KEY even if parent has one", () => {
  const parent = { PATH: "/bin", EROS_ANTHROPIC_API_KEY: "sk-ant-api03-AAAAAAAAAAAAAAAAAAAA" };
  const env = childEnv(parent, {
    mcpUrl: "http://127.0.0.1:9/mcp",
    mcpToken: "tok",
    auth: "login",
  });
  assert.equal(env.ANTHROPIC_API_KEY, undefined);
  assert.equal(env.CLAUDE_CONFIG_DIR, undefined);
});

test("child env injects MCP and optional Anthropic key without copying parent secrets", () => {
  const parent = { PATH: "/bin", EROS_ANTHROPIC_API_KEY: "sk-ant-api03-AAAAAAAAAAAAAAAAAAAA", SECRET_DB: "x" };
  const env = childEnv(parent, {
    mcpUrl: "http://127.0.0.1:9/mcp",
    mcpToken: "tok",
    auth: "api-key",
    apiKey: "sk-ant-api03-AAAAAAAAAAAAAAAAAAAA",
    configDir: "/tmp/cfg",
  });
  assert.equal(env.EROS_MCP_URL, "http://127.0.0.1:9/mcp");
  assert.equal(env.ANTHROPIC_API_KEY, "sk-ant-api03-AAAAAAAAAAAAAAAAAAAA");
  assert.equal(env.SECRET_DB, undefined);
});

test("inspectClaudeAuth reports blockers without printing secrets", () => {
  const s = inspectClaudeAuth({ EROS_CLAUDE_AUTH: "api-key" });
  assert.equal(s.apiKeyConfigured, false);
  assert.equal(s.canStartChild, false);
  assert.ok(s.blocker);
});