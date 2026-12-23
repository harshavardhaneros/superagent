import { cpSync, readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import type { ClaudeAuthMode } from "./auth.ts";
import { mcpConfigJson } from "../../mcp/eros-qc-mcp.ts";
import { erosPaths } from "../../paths.ts";

/** Unified plugin tree used when staging qc-reviewer for Opus sessions. */
export function pluginDir(): string {
  return erosPaths().pluginDir;
}

export const QC_AGENT = "eros:qc-reviewer";
export const MCP_GET = "mcp__eros_qc__get_qc_packet";
export const MCP_PICTURE = "mcp__eros_qc__get_qc_picture";
export const MCP_ADD = "mcp__eros_qc__add_qc_answers";
export const MCP_RECORD = "mcp__eros_qc__record_qc_verdict";
export const MCP_MISS = "mcp__eros_qc__record_qc_miss";

const DENIED = ["Bash", "Write", "Edit", "WebFetch", "WebSearch"];

export function harnessSettings(): Record<string, unknown> {
  return { disableAllHooks: true, permissions: { deny: DENIED.map((t) => t) } };
}

export interface SessionFiles {
  cwd: string;
  pluginDir: string;
  settingsFile: string;
  mcpFile: string;
  configDir: string;
}

export function prepareQcSessionDir(scratch: string, opusModel: string): SessionFiles {
  mkdirSync(scratch, { recursive: true });
  const cwd = join(scratch, "work");
  mkdirSync(cwd, { recursive: true });
  const stagedPluginRoot = join(scratch, "plugin");
  mkdirSync(stagedPluginRoot, { recursive: true });
  // Stage qc-reviewer with MCP tools + Opus model (do not mutate repo plugin).
  const repoPlugin = pluginDir();
  const agentSrc = join(repoPlugin, "agents", "qc-reviewer.md");
  const agentMd = readFileSync(agentSrc, "utf8");
  // Keep Skill in the reviewer's own tool list: without it the agent cannot load eros:qc-judgement
  // (328/328 earlier sessions never loaded it). Task rules are also embedded in get_qc_packet.review_rules.
  let stagedAgent = agentMd.replace(/^tools:\s*.+$/m, `tools: ${MCP_GET}, ${MCP_PICTURE}, ${MCP_ADD}, ${MCP_RECORD}, ${MCP_MISS}, Skill`);
  if (/^model:\s*\S+$/m.test(stagedAgent)) {
    stagedAgent = stagedAgent.replace(/^model:\s*\S+$/m, `model: ${opusModel}`);
  } else {
    stagedAgent = stagedAgent.replace(/^---\r?\n/, `---\nmodel: ${opusModel}\n`);
  }
  const agentsDir = join(stagedPluginRoot, "agents");
  mkdirSync(agentsDir, { recursive: true });
  writeFileSync(join(agentsDir, "qc-reviewer.md"), stagedAgent);
  const manifestDir = join(stagedPluginRoot, ".claude-plugin");
  mkdirSync(manifestDir, { recursive: true });
  if (existsSync(join(repoPlugin, ".claude-plugin", "plugin.json"))) {
    writeFileSync(join(manifestDir, "plugin.json"), readFileSync(join(repoPlugin, ".claude-plugin", "plugin.json")));
  } else {
    writeFileSync(join(manifestDir, "plugin.json"), JSON.stringify({ name: "eros", version: "0.1.0", description: "EROS QC" }));
  }
  const stagedSkillsRoot = join(stagedPluginRoot, "skills");
  mkdirSync(stagedSkillsRoot, { recursive: true });
  for (const skillName of ["qc-judgement", "reference-sheets"] as const) {
    const skillSrc = join(repoPlugin, "skills", skillName);
    if (existsSync(skillSrc)) {
      cpSync(skillSrc, join(stagedSkillsRoot, skillName), { recursive: true });
    }
  }
  const settingsFile = join(scratch, "settings.json");
  writeFileSync(settingsFile, `${JSON.stringify(harnessSettings(), null, 2)}\n`);
  const mcpFile = join(scratch, "mcp.json");
  writeFileSync(mcpFile, `${JSON.stringify(mcpConfigJson(), null, 2)}\n`);
  const configDir = join(scratch, "claude-config");
  mkdirSync(configDir, { recursive: true });
  return { cwd, pluginDir: stagedPluginRoot, settingsFile, mcpFile, configDir };
}

export function claudeQcArgs(input: {
  prompt: string;
  files: SessionFiles;
  auth: ClaudeAuthMode;
  opusModel: string;
}): string[] {
  const allowed = [MCP_GET, MCP_PICTURE, MCP_ADD, MCP_RECORD, MCP_MISS, "Read(./plugin/**)", `Agent(${QC_AGENT})`, "Skill(eros:qc-judgement)"];
  return [
    "-p",
    input.prompt,
    "--agent",
    QC_AGENT,
    ...(input.auth === "api-key" ? ["--bare"] : []),
    "--restricted",
    "--setting-sources",
    "",
    "--settings",
    input.files.settingsFile,
    "--strict-mcp-config",
    "--mcp-config",
    input.files.mcpFile,
    "--plugin-dir",
    input.files.pluginDir,
    "--add-dir",
    input.files.pluginDir,
    "--tools",
    "Skill,Read,Agent",
    "--allowedTools",
    allowed.join(","),
    "--disallowedTools",
    DENIED.join(","),
    "--permission-mode",
    "dontAsk",
    "--permission-prompts",
    "none",
    "--no-chrome",
    "--no-session-persistence",
    "--output-format",
    "stream-json",
    "--verbose",
    "--model",
    input.opusModel,
  ];
}