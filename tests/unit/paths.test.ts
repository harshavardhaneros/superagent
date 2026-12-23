import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  discoverRepoRoot,
  ErosPathError,
  erosPaths,
  resetErosPathsCacheForTests,
  resolveErosPaths,
} from "../../src/paths.ts";

function scaffoldRepo(root: string): void {
  mkdirSync(join(root, "plugin", "eros", ".claude-plugin"), { recursive: true });
  writeFileSync(join(root, "plugin", "eros", ".claude-plugin", "plugin.json"), "{}");
  mkdirSync(join(root, "apps", "production", "src"), { recursive: true });
  mkdirSync(join(root, "fixtures"), { recursive: true });
}

test("discoverRepoRoot respects EROS_REPO_ROOT", () => {
  const root = mkdtempSync(join(tmpdir(), "eros-paths-"));
  scaffoldRepo(root);
  const found = discoverRepoRoot({ EROS_REPO_ROOT: root });
  assert.equal(found, root);
});

test("resolveErosPaths applies defaults and overrides", () => {
  const root = mkdtempSync(join(tmpdir(), "eros-paths-"));
  scaffoldRepo(root);
  const customPlugin = join(root, "plugin", "eros");
  const customOut = join(root, "var", "working");
  const paths = resolveErosPaths({
    env: {
      EROS_REPO_ROOT: root,
      EROS_PLUGIN_DIR: customPlugin,
      EROS_OUTPUT_ROOT: customOut,
      EROS_SERVER_ROOT: join(root, "apps", "production", "src"),
    },
    validate: true,
  });
  assert.equal(paths.repoRoot, root);
  assert.equal(paths.pluginDir, customPlugin);
  assert.equal(paths.serverRoot, join(root, "apps", "production", "src"));
  assert.equal(paths.outputRoot, customOut);
  assert.equal(paths.fixturesRoot, join(root, "fixtures"));
  assert.equal(paths.modelsRoot, join(root, "models"));
  assert.equal(paths.referenceRoot, join(root, ".reference"));
});

test("resolveErosPaths relative outputRoot is repo-anchored", () => {
  const root = mkdtempSync(join(tmpdir(), "eros-paths-"));
  scaffoldRepo(root);
  const paths = resolveErosPaths({ env: { EROS_REPO_ROOT: root } });
  assert.equal(paths.outputRoot, join(root, "outputs"));
});

test("discoverRepoRoot fails clearly without marker", () => {
  const root = mkdtempSync(join(tmpdir(), "eros-paths-"));
  assert.throws(() => discoverRepoRoot({ EROS_REPO_ROOT: root }), ErosPathError);
});

test("default serverRoot resolves to apps/production/src", () => {
  const root = mkdtempSync(join(tmpdir(), "eros-paths-"));
  scaffoldRepo(root);
  const paths = resolveErosPaths({ env: { EROS_REPO_ROOT: root } });
  assert.equal(paths.serverRoot, join(root, "apps", "production", "src"));
});

test("erosPaths caches until reset", () => {
  resetErosPathsCacheForTests();
  const a = erosPaths();
  const b = erosPaths();
  assert.equal(a.repoRoot, b.repoRoot);
  resetErosPathsCacheForTests();
});