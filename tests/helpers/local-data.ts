import { existsSync, readdirSync, statSync } from "node:fs";

/**
 * Some regression tests read pictures, QC files and ledgers from earlier runs (outputs/AARAV_DEMO,
 * outputs/THE_LAST_LETTER, outputs/PRJ_1147_CALL, runtime/...). Those stay on the machine that made them and are
 * not in git, so on a fresh checkout (a new PC) these tests are skipped with the reason instead of failing.
 * An empty folder counts as missing: other tests create empty project folders under outputs/ as they run.
 * Use as the options argument: test("name", needsLocalData("outputs/AARAV_DEMO"), () => { ... }).
 */
export function needsLocalData(...paths: string[]): { skip: string | false } {
  const present = (path: string) => existsSync(path) && (!statSync(path).isDirectory() || readdirSync(path).length > 0);
  const missing = paths.filter((path) => !present(path));
  return { skip: missing.length ? `needs local data that is not in git: ${missing.join(", ")}` : false };
}
