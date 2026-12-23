import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** Run a relocated operator script; keeps legacy `scripts/<name>.ts` entry points working. */
export function dispatchRelocatedScript(subdir: string, fileName: string): never {
  const target = join(dirname(fileURLToPath(import.meta.url)), subdir, fileName);
  const result = spawnSync(process.execPath, ["--experimental-strip-types", target, ...process.argv.slice(2)], {
    stdio: "inherit",
  });
  process.exit(result.status ?? 1);
}