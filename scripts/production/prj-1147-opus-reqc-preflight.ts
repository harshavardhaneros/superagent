/**
 * Safe PRJ_1147 Claude Code login + MCP preflight (no image generation).
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { loadConfig } from "../../src/config.ts";
import { startEphemeralQcMcpHttp } from "../../src/mcp/ephemeral-qc-mcp-http.ts";
import { buildGetQcPacketPayload } from "../../src/mcp/eros-qc-mcp.ts";
import { assertClaudeCodeReady } from "../../src/qc/claude-code/run-opus-image-qc.ts";
import { inspectClaudeAuth } from "../../src/qc/claude-code/auth.ts";
import { requestedOpusModel, semanticReviewerConfigurationId } from "../../src/qc/claude-code/opus-model.ts";
import { claudeOpusDryRuntime, historicalIntegritySnapshot } from "../../src/qc/reqc-batch.ts";
import { getQcPacketForAsset } from "../../src/qc/get-qc-packet-for-asset.ts";
import { reviewerHostStatus } from "../../src/qc/reviewer-host.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { QC_AGENT } from "../../src/qc/claude-code/session-profile.ts";

process.env.EROS_ALLOW_CLAUDE_CODE_QC = "1";
process.env.EROS_CLAUDE_AUTH = process.env.EROS_CLAUDE_AUTH ?? "login";
process.env.EROS_SEMANTIC_REVIEWER = "claude_code_opus";

let manifestPath = process.argv[2];
if (!manifestPath) {
  const dir = "outputs/PRJ_1147_CALL/claude-opus-reqc";
  if (existsSync(dir)) {
    const batches = readdirSync(dir).sort();
    const last = batches.at(-1);
    if (last) manifestPath = join(dir, last, "batch-manifest.json");
  }
}

const checks: Array<{ id: string; ok: boolean; detail: string }> = [];
const auth = inspectClaudeAuth(process.env);
checks.push({
  id: "auth_login_mode",
  ok: auth.loginMode && auth.canStartChild,
  detail: auth.blocker ?? `mode=${auth.authMode} cli=${auth.cliBin}`,
});
checks.push({
  id: "reviewer_host_ready",
  ok: reviewerHostStatus(process.env).state === "claude_code_opus_ready",
  detail: reviewerHostStatus(process.env).state === "reviewer_unavailable"
    ? (reviewerHostStatus(process.env) as { reason: string }).reason
    : "claude_code_opus_ready",
});

let bin = "claude";
let model = "";
try {
  ({ bin } = assertClaudeCodeReady(process.env));
  model = requestedOpusModel(process.env);
  checks.push({ id: "model_claude_opus_55", ok: model === "claude-opus-5-5", detail: model });
} catch (error) {
  checks.push({
    id: "claude_cli",
    ok: false,
    detail: error instanceof Error ? error.message : String(error),
  });
}

checks.push({ id: "qc_reviewer_agent", ok: existsSync("plugin/eros/agents/qc-reviewer.md"), detail: "plugin/eros/agents/qc-reviewer.md" });
checks.push({ id: "reviewer_agent_id", ok: true, detail: QC_AGENT });

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/PRJ_1147_CALL/project.json", "utf8")));
const projectDir = store.projectDir(project.projectId);
const runtime = claudeOpusDryRuntime();
checks.push({ id: "dry_runtime", ok: runtime.ready, detail: runtime.reason ?? runtime.model });

if (manifestPath && existsSync(manifestPath)) {
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { integrityBefore?: ReturnType<typeof historicalIntegritySnapshot> };
  const after = historicalIntegritySnapshot(projectDir);
  const stable = manifest.integrityBefore
    ? Object.entries(manifest.integrityBefore.qcJson).every(([id, hash]) => after.qcJson[id] === hash)
    : true;
  checks.push({ id: "historical_qc_json_unchanged", ok: stable, detail: stable ? "placeholder qc.json hashes match" : "drift" });
}

const coreOk = () => checks.filter((c) => c.id !== "historical_qc_json_unchanged" && c.id !== "ephemeral_mcp_http").every((c) => c.ok);
if (coreOk() && manifestPath && existsSync(manifestPath)) {
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { evaluations: Array<{ assetId: string; dryRunReady: boolean }> };
  const sampleId = manifest.evaluations.find((e) => e.dryRunReady)?.assetId;
  if (sampleId) {
    const asset = store.getAsset(project.projectId, sampleId);
    const mcp = await startEphemeralQcMcpHttp({
      store,
      project,
      reviewerMode: "claude_code_opus",
      reviewerConfigurationId: semanticReviewerConfigurationId(model),
      resolvedModel: model,
      persistAssetQc: false,
      allowStaleLineage: true,
      answerDrafts: new Map(),
      packetImagesByTarget: new Map(),
    });
    try {
      const built = getQcPacketForAsset({
        store,
        project,
        asset,
        semanticReviewerMode: "defer_to_agent",
        referenceView: asset.deliverableType === "character_reference_sheet" ? asset.view : undefined,
      });
      const payload = buildGetQcPacketPayload(
        {
          store,
          project,
          reviewerMode: "claude_code_opus",
          reviewerConfigurationId: semanticReviewerConfigurationId(model),
          resolvedModel: model,
          persistAssetQc: false,
          allowStaleLineage: true,
          answerDrafts: new Map(),
          packetImagesByTarget: new Map(),
        },
        { project_id: project.projectId, level: "image_asset", target_id: sampleId },
      );
      const packetOk = Boolean(payload.packet_id) && built.images.length > 0;
      checks.push({
        id: "ephemeral_mcp_http",
        ok: packetOk,
        detail: packetOk ? `packet ok sample=${sampleId} tools=${mcp.toolCalls().join(",") || "pending"}` : "packet build failed",
      });
    } finally {
      await mcp.close();
    }
  }
}

const loginProbe = auth.loginMode
  ? spawnSync(bin, ["auth", "status"], { encoding: "utf8", timeout: 15_000 })
  : null;
if (loginProbe) {
  const out = `${loginProbe.stdout ?? ""}${loginProbe.stderr ?? ""}`.slice(0, 200);
  checks.push({
    id: "claude_login_status",
    ok: loginProbe.status === 0,
    detail: loginProbe.status === 0 ? "authenticated" : out.replace(/\s+/g, " ").trim() || `exit=${loginProbe.status}`,
  });
}

const ready = checks.every((c) => c.ok);
const outPath = join(projectDir, "prj-1147-opus-reqc-preflight.json");
writeFileSync(outPath, JSON.stringify({ at: new Date().toISOString(), ready, checks, manifestPath }, null, 2));
console.log(JSON.stringify({ ready, outPath, checks }, null, 2));
process.exit(ready ? 0 : 1);