import { existsSync } from "node:fs";
import { dirname, isAbsolute, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Resolved filesystem boundaries for the EROS monorepo and Production API stub. */
export interface ErosPaths {
  /** Git checkout / monorepo root (not the Asset Manager). */
  repoRoot: string;
  /** Unified Claude plugin directory (`plugin/eros`). */
  pluginDir: string;
  /** Server implementation root (`apps/production/src`; `EROS_SERVER_ROOT` override). */
  serverRoot: string;
  /**
   * Production API working files (local stand-in for API `local_files`).
   * Not the external Asset Manager canonical store.
   */
  outputRoot: string;
  /** World-bible JSON fixtures for dev and tests. */
  fixturesRoot: string;
  /** Optional on-disk model weights (e.g. Qwen). */
  modelsRoot: string;
  /** Read-only reference trees (v2multi, archives). */
  referenceRoot: string;
}

const PLUGIN_MARKER = join("plugin", "eros", ".claude-plugin", "plugin.json");

export class ErosPathError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ErosPathError";
  }
}

function normalizeDir(path: string): string {
  return normalize(resolve(path));
}

function assertDirectory(label: string, path: string, required: boolean): void {
  if (!required) return;
  if (!existsSync(path)) {
    throw new ErosPathError(`${label} does not exist: ${path}`);
  }
}

/**
 * Locate repository root from this module (`apps/production/src/paths.ts`).
 * Override with `EROS_REPO_ROOT` when set.
 */
export function discoverRepoRoot(env: NodeJS.ProcessEnv = process.env): string {
  const explicit = env.EROS_REPO_ROOT?.trim();
  if (explicit) {
    const root = normalizeDir(explicit);
    if (!existsSync(join(root, PLUGIN_MARKER))) {
      throw new ErosPathError(`EROS_REPO_ROOT is not a valid EROS checkout (missing ${PLUGIN_MARKER}): ${root}`);
    }
    return root;
  }
  let dir = normalizeDir(dirname(fileURLToPath(import.meta.url)));
  for (let depth = 0; depth < 12; depth += 1) {
    if (existsSync(join(dir, PLUGIN_MARKER))) return dir;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new ErosPathError(
    "Could not discover EROS repository root. Set EROS_REPO_ROOT to the super_agent checkout.",
  );
}

function resolvePathOverride(env: NodeJS.ProcessEnv, key: string, repoRoot: string, fallbackRelative: string): string {
  const raw = env[key]?.trim();
  const chosen = raw || fallbackRelative;
  return isAbsolute(chosen) ? normalizeDir(chosen) : normalizeDir(join(repoRoot, chosen));
}

/** Working-file store root (not Asset Manager). Relative values anchor to `repoRoot`. */
export function normalizeWorkingOutputRoot(repoRoot: string, raw: string | undefined): string {
  const chosen = raw?.trim() || "outputs";
  return isAbsolute(chosen) ? normalizeDir(chosen) : normalizeDir(join(repoRoot, chosen));
}

function resolveOutputRoot(env: NodeJS.ProcessEnv, repoRoot: string): string {
  return normalizeWorkingOutputRoot(repoRoot, env.EROS_OUTPUT_ROOT);
}

/**
 * Resolve path boundaries once. Pass `env` in tests; production code uses `process.env`.
 * When `validate` is true, checks that plugin dir and server root exist.
 */
export function resolveErosPaths(options?: {
  env?: NodeJS.ProcessEnv;
  validate?: boolean;
}): ErosPaths {
  const env = options?.env ?? process.env;
  const validate = options?.validate ?? false;
  const repoRoot = discoverRepoRoot(env);
  const pluginDir = env.EROS_PLUGIN_DIR?.trim()
    ? normalizeDir(env.EROS_PLUGIN_DIR.trim())
  : normalizeDir(join(repoRoot, "plugin", "eros"));
  const serverRoot = resolvePathOverride(env, "EROS_SERVER_ROOT", repoRoot, "apps/production/src");
  const outputRoot = resolveOutputRoot(env, repoRoot);
  const fixturesRoot = resolvePathOverride(env, "EROS_FIXTURES_ROOT", repoRoot, "fixtures");
  const modelsRoot = resolvePathOverride(env, "EROS_MODELS_ROOT", repoRoot, "models");
  const referenceRoot = resolvePathOverride(env, "EROS_REFERENCE_ROOT", repoRoot, ".reference");

  if (validate) {
    assertDirectory("pluginDir", pluginDir, true);
    assertDirectory("serverRoot", serverRoot, true);
    assertDirectory("fixturesRoot", fixturesRoot, false);
  }

  return {
    repoRoot,
    pluginDir,
    serverRoot,
    outputRoot,
    fixturesRoot,
    modelsRoot,
    referenceRoot,
  };
}

let cached: ErosPaths | undefined;

/** Cached paths for the process (immutable after first call). */
export function erosPaths(): ErosPaths {
  if (!cached) cached = resolveErosPaths();
  return cached;
}

/** Test helper — clears the module cache. */
export function resetErosPathsCacheForTests(): void {
  cached = undefined;
}