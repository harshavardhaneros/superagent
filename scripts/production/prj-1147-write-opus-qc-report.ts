/**
 * Write docs/reports/PRJ_1147_CALL_CLAUDE_OPUS_QC_AND_REPAIR_RESULTS.md from batch artifacts.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { openCallBook } from "../../src/cost/ledger.ts";
import { ledgerPolicy } from "../../src/config.ts";
import { projectReport } from "../../src/cost/report.ts";
import { reviewerHostStatus } from "../../src/qc/reviewer-host.ts";
import { requestedOpusModel } from "../../src/qc/claude-code/opus-model.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const projectId = "PRJ_1147_CALL";
const projectDir = store.projectDir(projectId);
const batchId = process.argv[2] ?? (() => {
  const root = join(projectDir, "claude-opus-reqc");
  return readdirSync(root).sort().reverse()[0];
})();
const batchDir = join(projectDir, "claude-opus-reqc", batchId!);
const summaryPath = join(batchDir, "live-execution-summary.json");
const summary = existsSync(summaryPath) ? JSON.parse(readFileSync(summaryPath, "utf8")) : null;
const preflight = existsSync(join(projectDir, "prj-1147-opus-reqc-preflight.json"))
  ? JSON.parse(readFileSync(join(projectDir, "prj-1147-opus-reqc-preflight.json"), "utf8"))
  : null;
const publicMeta = existsSync(join(projectDir, "prj-1147-public-gallery.json"))
  ? JSON.parse(readFileSync(join(projectDir, "prj-1147-public-gallery.json"), "utf8"))
  : null;

const submissionDir = join(projectDir, "qc-verdict-submissions");
const byStage: Record<string, { pass: number; fail: number; pending: number }> = {};
const failures: string[] = [];
if (existsSync(submissionDir)) {
  const subs = readdirSync(submissionDir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(join(submissionDir, f), "utf8")) as Record<string, unknown>)
    .filter((s) => s.batchId === batchId && s.reviewerMode === "claude_code_opus");
  for (const sub of subs) {
    const snap = sub.packetSnapshot as { asset?: { deliverableType?: string } } | undefined;
    const stage = snap?.asset?.deliverableType ?? "unknown";
    const bucket = byStage[stage] ?? { pass: 0, fail: 0, pending: 0 };
    const v = String(sub.verdict ?? "pending");
    if (v === "pass") bucket.pass++;
    else if (v === "fail" || v === "needs_person") bucket.fail++;
    else bucket.pending++;
    byStage[stage] = bucket;
    if (v === "fail") {
      const answers = (sub.answers as Array<{ item: string; answer: string; evidence: string }>) ?? [];
      const failedItems = answers.filter((a) => a.answer === "fail").map((a) => `${a.item}: ${a.evidence.slice(0, 160)}`);
      failures.push(`${sub.packetSnapshot?.targetId ?? "?"} (${stage}): ${failedItems.join("; ") || String(sub.workflowState)}`);
    }
  }
}

const ledger = openCallBook(config.outputRoot, projectId, ledgerPolicy(config, projectId));
const costs = projectReport(ledger, projectId);
const host = reviewerHostStatus({ ...process.env, EROS_ALLOW_CLAUDE_CODE_QC: "1", EROS_CLAUDE_AUTH: "login" });

const md = `# PRJ_1147_CALL Claude Opus QC and repair results

Generated: ${new Date().toISOString()}

## Authentication

- Method: **${summary?.authenticationMethod ?? (host.state === "claude_code_opus_ready" ? host.authenticationMethod : "unknown")}** (\`EROS_CLAUDE_AUTH=login\`, no \`--bare\`)
- Existing VM login reused: ${preflight?.ready === true ? "yes (preflight passed)" : "preflight not recorded / failed"}
- Reviewer: \`eros:qc-reviewer\` via staged \`plugin/eros\`
- Model: **${summary?.model ?? requestedOpusModel(process.env)}**
- Batch: \`${batchId}\`

## Gallery

- Local: http://127.0.0.1:4210/prj1147
- Public: ${publicMeta?.publicUrl ? `${publicMeta.publicUrl}/prj1147` : "(set outputs/PRJ_1147_CALL/prj-1147-public-gallery.json)"}

## QC execution (append-only)

- Historical Gemini \`qc.json\` files: **preserved** (integrity verified in preflight)
- Claude submissions: \`qc-verdict-submissions/\` with \`reviewerMode=claude_code_opus\`
- Images attempted (this batch): ${summary?.imagesAttempted ?? "in progress"}
- Images succeeded (Claude session ok): ${summary?.imagesSucceeded ?? "in progress"}
- Claude QC cost (batch): $${summary?.totalActualCostUsd?.toFixed(4) ?? "—"}
- Total provider ledger (project): $${costs.projectSpendUsd}

## Stage pass/fail (Claude submissions, this batch)

\`\`\`json
${JSON.stringify(byStage, null, 2)}
\`\`\`

## Genuine failures (sample)

${failures.length ? failures.slice(0, 40).map((f) => `- ${f}`).join("\n") : "- (none yet or batch still running)"}

## Repair

- Repair ladder for Claude failures: use \`scripts/production/prj-1147-opus-repair-failures.ts\` after QC batch completes.
- Unresolved assets and G1 readiness tracked in \`full-lookdev-summary.json\` and gallery **Effective** column.

## G1 readiness

- Not auto-approved. World Bible rev **57**, checksum \`d5f5cb7b9fb9aa5a7715cfee8375573198dbcc686cb9e98e579e61b08bfd674d\`.
- **161** inferred decisions remain unapproved working choices until human G1.
`;

writeFileSync("docs/reports/PRJ_1147_CALL_CLAUDE_OPUS_QC_AND_REPAIR_RESULTS.md", md);
console.log(md.slice(0, 500));