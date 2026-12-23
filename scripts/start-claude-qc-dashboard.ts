import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const target = join(dirname(fileURLToPath(import.meta.url)), "dev", "start-claude-qc-dashboard.ts");
const result = spawnSync(process.execPath, ["--experimental-strip-types", target, ...process.argv.slice(2)], {
  stdio: "inherit",
});
process.exit(result.status ?? 1);