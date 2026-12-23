import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * One live QC batch per project at a time.
 *
 * On 2026-12-21 two Opus batches ran concurrently on PRJ_1147_CALL. The older
 * one (started 09:15, stale code in memory) recorded its verdicts last and
 * overwrote correct passes from the newer batch. The lock prevents that.
 */
function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

export function acquireLiveQcLock(projectDir: string, batchId: string): () => void {
  const path = join(projectDir, ".live-qc.lock");
  if (existsSync(path)) {
    let holder: { pid?: number; batchId?: string; startedAt?: string } = {};
    try {
      holder = JSON.parse(readFileSync(path, "utf8"));
    } catch {
      // unreadable lock: treat as stale
    }
    if (holder.pid && pidAlive(holder.pid)) {
      throw new Error(
        `Live QC batch ${holder.batchId ?? "?"} (pid ${holder.pid}, started ${holder.startedAt ?? "?"}) is still running on this project. `
        + `Wait for it or stop it; concurrent batches overwrite each other's verdicts.`,
      );
    }
  }
  writeFileSync(path, JSON.stringify({ pid: process.pid, batchId, startedAt: new Date().toISOString() }));
  const release = () => {
    try {
      const current = JSON.parse(readFileSync(path, "utf8")) as { pid?: number };
      if (current.pid === process.pid) rmSync(path);
    } catch {
      // already gone
    }
  };
  process.once("exit", release);
  return release;
}
