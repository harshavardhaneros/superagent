import { test } from "node:test";
import assert from "node:assert/strict";
import { CHARACTER_DESIGN_QC_CHECKLIST_VERSION } from "../../src/qc/character-design-checklist.ts";
import { prepareReQcEvaluation } from "../../src/qc/reqc-batch.ts";
import { resolveTaskQcMetadata } from "../../src/qc/task-qc-registry.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { loadConfig } from "../../src/config.ts";
import { readFileSync } from "node:fs";
import { needsLocalData } from "../helpers/local-data.ts";

test("character design QC metadata persists v2_simple label", () => {
  delete process.env.EROS_QC_CHECKLIST_PROFILE;
  const meta = resolveTaskQcMetadata("character_design");
  assert.equal(meta.checklistVersion, CHARACTER_DESIGN_QC_CHECKLIST_VERSION);
  assert.equal(meta.checklistVersion, "character_design_v2_simple");
});

test("prepareReQcEvaluation agrees with resolveTaskQcMetadata for design assets", needsLocalData("outputs/THE_LAST_LETTER"), () => {
  delete process.env.EROS_QC_CHECKLIST_PROFILE;
  const config = loadConfig();
  const store = new FileAssetStore(config.outputRoot);
  const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
  const design = store.listAssets(project.projectId).find((a) => a.deliverableType === "character_design");
  assert.ok(design);
  const prep = prepareReQcEvaluation({
    store,
    project,
    asset: design!,
    claudeRuntimeReady: true,
    budgetAuthorized: true,
    priorSubmissionIds: [],
    reviewerModel: "claude-opus-5-5",
  });
  assert.equal(prep.checklistVersion, resolveTaskQcMetadata("character_design").checklistVersion);
});