/**
 * One repair smoke: character revision from repair-smoke-prep.json (paid generation).
 * Usage: NANO_BANANA_ALLOW_PAID=true npx tsx scripts/repair/tll-repair-smoke-execute.ts --live --confirm-paid
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { measureImage } from "../../src/qc/review.ts";
import { technicalChecks } from "../../src/qc/technical-v2.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { runCharacterRevision } from "../../src/workflows/run.ts";
import { NanoBananaClient } from "../../src/provider/nano-banana.ts";
import { MockNanoBanana } from "../../src/provider/mock-nano-banana.ts";
import { openCallBook, ledgerPolicy } from "../../src/provider/call-book.ts";

const CAMPAIGN = "tll_repair_campaign_2026-12-18_audit";
const args = process.argv.slice(2);
const live = args.includes("--live");
const confirmPaid = args.includes("--confirm-paid");
if (!live || !confirmPaid) {
  console.error("Requires --live --confirm-paid");
  process.exit(1);
}

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const projectDir = store.projectDir(project.projectId);
const prep = JSON.parse(readFileSync(join(projectDir, "repair-campaigns", CAMPAIGN, "repair-smoke-prep.json"), "utf8")) as {
  assetId: string;
  character: string;
  repairPrompt: string;
  parentSha256: string;
};
const repairDir = join(projectDir, "repair-campaigns", CAMPAIGN, "repairs");
mkdirSync(repairDir, { recursive: true });

const ledger = openCallBook(config.outputRoot, project.projectId, ledgerPolicy(config, project.projectId));
const provider = live
  ? new NanoBananaClient({
      modelId: config.model,
      apiKey: config.apiKey ?? "",
      apiBase: config.apiBase,
      apiVersion: config.apiVersion,
      timeoutMs: config.timeoutMs,
      allowPaid: config.allowPaid,
      confirmPaid,
      estimateUsd: config.estimateUsd,
      imageSize: config.imageSize,
    })
  : new MockNanoBanana(config.model);
const deps = { store, provider, imageSize: config.imageSize, maxPaidCalls: config.maxCalls, ledger };
const result = await runCharacterRevision(
  { project, characterCode: prep.character, parentAssetId: prep.assetId, note: prep.repairPrompt },
  deps,
);

const child = result.assets[0];
const record: Record<string, unknown> = {
  campaignId: CAMPAIGN,
  executedAt: new Date().toISOString(),
  parentAssetId: prep.assetId,
  parentSha256: prep.parentSha256,
  repairPrompt: prep.repairPrompt,
  workflowStatus: result.status,
  message: result.message,
  childAssetId: child?.assetId ?? null,
  childSha256: child ? createHash("sha256").update(store.readBytes(child)).digest("hex") : null,
  parentAssetIdOnChild: child?.parentAssetId ?? null,
  modelId: child?.modelId ?? null,
  generationCostUsd: null,
  technical: null as unknown,
  postRepairQcSubmissionId: null,
};

if (child) {
  const bytes = store.readBytes(child);
  const measured = measureImage(bytes, child.mimeType);
  record.technical = {
    checks: technicalChecks({ measured, aspectRatio: "3:4", sceneMean: null }),
    measured,
  };
}

writeFileSync(join(repairDir, `${prep.assetId}_smoke_attempt1.json`), JSON.stringify(record, null, 2));
console.log(JSON.stringify(record, null, 2));