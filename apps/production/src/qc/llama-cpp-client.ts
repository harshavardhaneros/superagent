import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inspectLlamaRuntime, llamaPaths, MTMD_FLAGS, RUNTIME_LIMITS, type RuntimeInspection } from "./llama-runtime.ts";

export interface MtmdRequest {
  prompt: string;
  images: Buffer[];
  timeoutMs?: number;
}

export interface MtmdResult {
  stdout: string;
  stderr: string;
  durationMs: number;
  peakRssKiB: number | null;
  exitCode: number;
}

let queue: Promise<unknown> = Promise.resolve();
let active: { pid: number } | null = null;

function oneAtATime<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(work, work);
  queue = run.then(() => undefined, () => undefined);
  return run;
}

/**
 * Runs one llama-mtmd-cli process after the CPU and checkpoint checks.
 * The process is killed on timeout and is not restarted.
 */
export function runMtmdReview(request: MtmdRequest, root?: string): Promise<MtmdResult> {
  return oneAtATime(() => runOnce(request, root));
}

async function runOnce(request: MtmdRequest, root?: string): Promise<MtmdResult> {
  const inspection = await inspectLlamaRuntime(root);
  if (inspection.state !== "available") {
    throw new Error(`Refusing to start llama.cpp: ${inspection.state}. ${inspection.detail}`);
  }
  if (active) throw new Error("A llama.cpp review is already running.");
  const paths = llamaPaths(root);
  const help = spawnSyncHelp(paths.binary);
  for (const flag of Object.values(MTMD_FLAGS)) {
    if (!help.includes(flag)) throw new Error(`The installed llama-mtmd-cli does not advertise ${flag}.`);
  }
  const dir = mkdtempSync(join(tmpdir(), "eros-mtmd-"));
  const imagePaths = request.images.map((bytes, index) => {
    const path = join(dir, `image-${index}.png`);
    writeFileSync(path, bytes);
    return path;
  });
  const args = mtmdArguments({ model: paths.model, projector: paths.projector, images: imagePaths, prompt: request.prompt });
  const started = Date.now();
  try {
    return await spawnMtmd(paths.binary, args, request.timeoutMs ?? RUNTIME_LIMITS.timeoutMs, started);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    active = null;
  }
}

/** Arguments verified against llama-mtmd-cli --help. Multiple images use one comma-separated --image value. */
export function mtmdArguments(input: { model: string; projector: string; images: string[]; prompt: string }): string[] {
  return [
    MTMD_FLAGS.model, input.model,
    MTMD_FLAGS.projector, input.projector,
    MTMD_FLAGS.image, input.images.join(","),
    MTMD_FLAGS.prompt, input.prompt,
    MTMD_FLAGS.context, String(RUNTIME_LIMITS.context),
    MTMD_FLAGS.predict, String(RUNTIME_LIMITS.predictTokens),
    MTMD_FLAGS.threads, String(RUNTIME_LIMITS.threads),
    MTMD_FLAGS.batchThreads, String(RUNTIME_LIMITS.threads),
    MTMD_FLAGS.temperature, String(RUNTIME_LIMITS.temperature),
    MTMD_FLAGS.imageMinTokens, String(RUNTIME_LIMITS.imageMinTokens),
    MTMD_FLAGS.imageMaxTokens, String(RUNTIME_LIMITS.imageMaxTokens),
    MTMD_FLAGS.gpuLayers, "0",
    MTMD_FLAGS.fit, "off",
    MTMD_FLAGS.noMmprojOffload,
    MTMD_FLAGS.noOpOffload,
    MTMD_FLAGS.noKvOffload,
  ];
}

function spawnSyncHelp(binary: string): string {
  const help = spawnSync(binary, ["--help"], { encoding: "utf8", timeout: 20_000 });
  return `${help.stdout}\n${help.stderr}`;
}

function spawnMtmd(binary: string, args: string[], timeoutMs: number, started: number): Promise<MtmdResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { stdio: ["ignore", "pipe", "pipe"] });
    if (!child.pid) {
      reject(new Error("llama-mtmd-cli did not start."));
      return;
    }
    active = { pid: child.pid };
    let stdout = "";
    let stderr = "";
    let peakRssKiB: number | null = null;
    let settled = false;
    const timer = setInterval(() => {
      peakRssKiB = Math.max(peakRssKiB ?? 0, readPeakRss(child.pid!));
      if (mapsNvidia(child.pid!)) {
        child.kill("SIGKILL");
        finish(new Error("llama-mtmd-cli mapped a GPU device and was stopped."));
      }
    }, 500);
    const killer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(new Error("llama-mtmd-cli timed out."));
    }, timeoutMs);
    const finish = (error?: Error, exitCode = 0) => {
      if (settled) return;
      settled = true;
      clearTimeout(killer);
      clearInterval(timer);
      if (error) reject(error);
      else resolve({ stdout, stderr, durationMs: Date.now() - started, peakRssKiB, exitCode });
    };
    child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
    child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
    child.on("error", (error) => finish(error));
    child.on("close", (code) => {
      if (code !== 0) finish(new Error(`llama-mtmd-cli exited ${code}.`));
      else finish(undefined, code ?? 0);
    });
  });
}

function mapsNvidia(pid: number): boolean {
  try {
    return readFileSync(`/proc/${pid}/maps`, "utf8").includes("nvidia");
  } catch {
    return false;
  }
}

function readPeakRss(pid: number): number {
  try {
    const text = readFileSync(`/proc/${pid}/status`, "utf8");
    const match = text.match(/VmHWM:\s+(\d+)/);
    return match ? Number(match[1]) : 0;
  } catch {
    return 0;
  }
}

export async function runtimeHealth(root?: string): Promise<RuntimeInspection> {
  return inspectLlamaRuntime(root);
}
