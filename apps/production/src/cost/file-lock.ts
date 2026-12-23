import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ORPHAN_LOCK_MS = 1_000;

function wait(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function ownerPid(lockDir: string): number | undefined {
  const path = join(lockDir, "owner");
  if (!existsSync(path)) return undefined;
  const pid = Number(readFileSync(path, "utf8"));
  return Number.isInteger(pid) && pid > 0 ? pid : undefined;
}

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** Removes a lock left by a dead process. A live owner is never removed. A lock with no owner file is removed only after it has aged, so a process that has just created the directory is not interrupted. */
export function reclaimStaleLock(lockDir: string): boolean {
  if (!existsSync(lockDir)) return false;
  const pid = ownerPid(lockDir);
  if (pid !== undefined && pidAlive(pid)) return false;
  if (pid === undefined && Date.now() - statSync(lockDir).mtimeMs < ORPHAN_LOCK_MS) return false;
  rmSync(lockDir, { recursive: true, force: true });
  return true;
}

export function withFileLock<T>(lockDir: string, fn: () => T): T {
  const deadline = Date.now() + 5_000;
  while (true) {
    try {
      mkdirSync(lockDir);
      const fd = openSync(join(lockDir, "owner"), "wx");
      try {
        writeFileSync(fd, String(process.pid));
      } finally {
        closeSync(fd);
      }
      try {
        return fn();
      } finally {
        rmSync(lockDir, { recursive: true, force: true });
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      if (Date.now() > deadline) throw new Error("Timed out waiting for the ledger lock.");
      reclaimStaleLock(lockDir);
      wait(15);
    }
  }
}
