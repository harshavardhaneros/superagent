/**
 * Audit corrected-batch costume Opus verdicts against submissions and World Bible garments.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";

const batchId = "prj_1147_opus_reqc_corrected_2026-12-21_fa04e454";
const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/PRJ_1147_CALL/project.json", "utf8")));
const projectDir = store.projectDir(project.projectId);
const subDir = join(projectDir, "qc-verdict-submissions");

function latestSub(assetId: string, sha: string) {
  const subs = readdirSync(subDir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(join(subDir, f), "utf8")) as Record<string, unknown>)
    .filter((s) => {
      const snap = s.packetSnapshot as { targetId?: string; asset?: { sha256?: string } } | undefined;
      return snap?.targetId === assetId && snap?.asset?.sha256 === sha && s.batchId === batchId;
    })
    .sort((a, b) => String(b.recordedAt).localeCompare(String(a.recordedAt)));
  return subs[0] as {
    verdict?: string;
    workflowState?: string;
    answers?: Array<{ item: string; answer: string; evidence: string }>;
    packetSnapshot?: { references?: unknown[] };
  } | undefined;
}

const liveDir = join(projectDir, "claude-opus-reqc", batchId, "live");
const rows: Array<Record<string, string>> = [];

for (const file of readdirSync(liveDir).filter((f) => f.endsWith(".json"))) {
  const live = JSON.parse(readFileSync(join(liveDir, file), "utf8")) as { assetId: string };
  const asset = store.getAsset(project.projectId, live.assetId);
  const costume = project.costumes.find((c) => c.code === asset.entityCode);
  const sub = latestSub(asset.assetId, asset.sha256);
  const answers = sub?.answers ?? [];
  const garment = answers.find((a) => a.item === "costume_fabric_colour_garments");
  const story = answers.find((a) => a.item === "costume_story_day");
  const identity = answers.find((a) => a.item === "costume_character_identity");
  const refs = (sub?.packetSnapshot?.references as unknown[] | undefined)?.length ?? 0;
  let classification = "genuine_visual_failure";
  if (garment?.answer === "pass" && story?.answer === "pass" && sub?.verdict === "fail") {
    classification = identity?.answer === "not_visible" || refs === 0
      ? "insufficient_evidence_or_missing_refs"
      : "reviewer_interpretation_or_identity_fail";
  }
  if (garment?.answer === "pass" && story?.answer === "pass" && sub?.verdict === "pass") {
    classification = "pass";
  }
  rows.push({
    lookCode: asset.entityCode,
    character: costume?.characterCode ?? "?",
    assetId: asset.assetId,
    verdict: sub?.verdict ?? "?",
    workflow: sub?.workflowState ?? "?",
    refsInPacket: String(refs),
    garmentQC: garment?.answer ?? "—",
    storyDayQC: story?.answer ?? "—",
    identityQC: identity?.answer ?? "—",
    classification,
    note: (garment?.evidence ?? identity?.evidence ?? "").slice(0, 160),
  });
}

const md = [
  "# PRJ_1147_CALL corrected costume audit",
  "",
  `Batch: \`${batchId}\``,
  "",
  "| Look | Character | Verdict | Garment | Story day | Identity | Refs in packet | Classification |",
  "|---|---|---|---|---|---|---|---|",
  ...rows.map(
    (r) =>
      `| ${r.lookCode} | ${r.character} | ${r.verdict} | ${r.garmentQC} | ${r.storyDayQC} | ${r.identityQC} | ${r.refsInPacket} | ${r.classification} |`,
  ),
  "",
  "## Summary",
  "",
  `- **Pass garment/story but overall fail:** ${rows.filter((r) => r.garmentQC === "pass" && r.storyDayQC === "pass" && r.verdict === "fail").length}`,
  `- **Missing refs in packet:** ${rows.filter((r) => r.refsInPacket === "0").length}`,
  "",
].join("\n");

const out = join(projectDir, "PRJ_1147_COSTUME_CORRECTED_AUDIT.md");
writeFileSync(out, md);
console.log(JSON.stringify({ out, rows }, null, 2));