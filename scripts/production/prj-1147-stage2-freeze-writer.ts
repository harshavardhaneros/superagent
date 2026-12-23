import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ProjectFixture } from "../../src/schemas.ts";
import type { FileAssetStore } from "../../src/storage/fs-store.ts";
import { loadPrj1147Gallery } from "../../src/review/prj-1147-gallery-data.ts";
import { loadConfig } from "../../src/config.ts";

export async function writeStage2FreezeArtifacts(
  store: FileAssetStore,
  project: ProjectFixture,
  sourceBatchId: string,
) {
  const config = loadConfig();
  const projectDir = store.projectDir(project.projectId);
  const reconPath = join(config.outputRoot, "PRJ_1147_CALL", "STAGE_02_SLOT_RECONCILIATION.json");
  const recon = JSON.parse(readFileSync(reconPath, "utf8")) as {
    generatedAt: string;
    counts: Record<string, number>;
    rows: unknown[];
  };
  const state = existsSync(join(projectDir, "stage2-completion-state.json"))
    ? JSON.parse(readFileSync(join(projectDir, "stage2-completion-state.json"), "utf8"))
    : {};
  const round2 = existsSync(join(projectDir, "stage2-repair-round2.json"))
    ? JSON.parse(readFileSync(join(projectDir, "stage2-repair-round2.json"), "utf8"))
    : null;
  const npReqc = existsSync(join(projectDir, "stage2-needs-person-reqc.json"))
    ? JSON.parse(readFileSync(join(projectDir, "stage2-needs-person-reqc.json"), "utf8"))
    : null;

  const c = recon.counts;
  const finalJson = {
    generatedAt: new Date().toISOString(),
    reconciliationAt: recon.generatedAt,
    sourceBatchId,
    batches: {
      initial: sourceBatchId,
      meeraCorrected: state.meeraReqcBatchId ?? null,
      repairsR1: state.repairQcBatchId ?? null,
      repairsR2: round2?.qcBatchId ?? null,
      needsPersonReqc: npReqc?.batchId ?? null,
    },
    counts: c,
    slots: recon.rows,
    completionState: state,
    repairRound2: round2?.results ?? [],
    needsPersonReqc: npReqc?.results ?? [],
  };
  writeFileSync(join(config.outputRoot, "PRJ_1147_CALL", "STAGE_02_REFERENCE_VIEWS_FINAL.json"), JSON.stringify(finalJson, null, 2));

  const freezeDecision = `**CONDITIONAL FREEZE** — ${c.finalPass}/${c.total} slots canonical **PASS**. **${c.finalFail} FAIL** (strict profile orientation; Nano round 2 still failed Opus). **${c.needsPerson} NEEDS_PERSON** (Studio review; do not auto-repair). Stage 3 must not treat FAIL slots as approved references without human sign-off.`;

  const md = [
    "# Stage 2 reference views freeze",
    "",
    `Generated: ${finalJson.generatedAt}`,
    "",
    "## Reconciled counts",
    "",
    "| Initial PASS | Initial FAIL | Final PASS | Final FAIL | NEEDS_PERSON |",
    "| ---: | ---: | ---: | ---: | ---: |",
    `| ${c.initialPass} | ${c.initialFail} | ${c.finalPass} | ${c.finalFail} | ${c.needsPerson} |`,
    "",
    "## Freeze decision",
    "",
    freezeDecision,
    "",
    "## Batches",
    `- Initial: \`${sourceBatchId}\``,
    `- MEERA corrected: \`${String(finalJson.batches.meeraCorrected ?? "—")}\``,
    `- Repairs R1: \`${String(finalJson.batches.repairsR1 ?? "—")}\``,
    `- Repairs R2: \`${String(finalJson.batches.repairsR2 ?? "—")}\``,
    `- NEEDS_PERSON re-QC: \`${String(finalJson.batches.needsPersonReqc ?? "—")}\``,
    "",
    "Per-slot evidence: `STAGE_02_SLOT_RECONCILIATION.json`.",
  ].join("\n");
  writeFileSync(join(config.outputRoot, "PRJ_1147_CALL", "STAGE_02_REFERENCE_VIEWS_FREEZE.md"), `${md}\n`);

  const gallery = loadPrj1147Gallery(store, project);
  writeFileSync(join(config.outputRoot, "PRJ_1147_CALL", "prj-1147-gallery-snapshot.json"), JSON.stringify(gallery, null, 2));
}