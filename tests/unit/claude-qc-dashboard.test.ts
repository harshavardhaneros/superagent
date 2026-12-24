import assert from "node:assert/strict";
import test from "node:test";
import { loadClaudeQcDashboardData } from "../../src/review/claude-qc-dashboard-data.ts";
import { TLL_TARGET_ASSETS } from "../../scripts/tll-target-assets.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { readFileSync } from "node:fs";
import { loadConfig } from "../../src/config.ts";
import { needsLocalData } from "../helpers/local-data.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const store = new FileAssetStore(loadConfig().outputRoot);

test("dashboard reads persisted data for targeted TLL assets (no fabricated verdicts)", needsLocalData("outputs/THE_LAST_LETTER"), () => {
  const payload = loadClaudeQcDashboardData({
    store,
    project,
    assetIds: Object.values(TLL_TARGET_ASSETS),
  });
  assert.equal(payload.rows.length, 2);
  for (const row of payload.rows) {
    assert.ok(row.assetId.startsWith("ast_"));
    assert.ok(row.targetSha256.length === 64);
    assert.ok(row.targetImageUrl.includes(row.assetId));
    if (row.submissionId) {
      assert.ok(row.answers.length > 0);
    }
  }
});