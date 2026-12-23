import { createHash } from "node:crypto";
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const PROJECT_ROOT = fileURLToPath(new URL("../../", import.meta.url));

export const LLAMA_MODEL = "Qwen3VL-8B-Instruct-Q4_K_M.gguf";
export const LLAMA_PROJECTOR = "mmproj-Qwen3VL-8B-Instruct-Q8_0.gguf";
export const LLAMA_REVISION = "f982a07559d4a2f6c8744d840bf6fccab30eea96";

export const EXPECTED_MODEL = {
  bytes: 5_027_784_800,
  sha256: "67d1659bfe71b89d50b45a4ad1a9e5b997e5bb16ce5da66a6a6167abd569e9e2",
};
export const EXPECTED_PROJECTOR = {
  bytes: 752_289_728,
  sha256: "c6ba85508d82f42590e6eb77d5340369ab6fecf107a7561d809523d8aa5f3bfd",
};

/** Flags confirmed from `llama-mtmd-cli --help` on the CPU build. Do not add others. */
export const MTMD_FLAGS = {
  model: "-m",
  projector: "--mmproj",
  image: "--image",
  prompt: "-p",
  context: "-c",
  predict: "-n",
  threads: "-t",
  batchThreads: "-tb",
  temperature: "--temp",
  imageMinTokens: "--image-min-tokens",
  imageMaxTokens: "--image-max-tokens",
  gpuLayers: "-ngl",
  fit: "--fit",
  noMmprojOffload: "--no-mmproj-offload",
  noOpOffload: "--no-op-offload",
  noKvOffload: "--no-kv-offload",
} as const;

export const RUNTIME_LIMITS = {
  threads: 8,
  context: 4096,
  imageMinTokens: 1024,
  imageMaxTokens: 1024,
  predictTokens: 512,
  temperature: 0,
  timeoutMs: 180_000,
  concurrency: 1,
};

const GPU_CACHE_FLAGS = ["GGML_CUDA", "GGML_VULKAN", "GGML_HIP", "GGML_METAL", "GGML_SYCL", "GGML_OPENCL", "GGML_MUSA", "GGML_RPC"];

export type RuntimeState =
  | "available"
  | "runtime_unavailable"
  | "model_unavailable"
  | "cpu_verification_failed"
  | "hash_mismatch"
  | "projector_mismatch";

export interface RuntimeInspection {
  state: RuntimeState;
  detail: string;
}

export function llamaPaths(root = PROJECT_ROOT) {
  return {
    binary: join(root, "runtime/llama-cpp-cpu/build/bin/llama-mtmd-cli"),
    cache: join(root, "runtime/llama-cpp-cpu/build/CMakeCache.txt"),
    model: join(root, "models/qwen3-vl-8b", LLAMA_MODEL),
    projector: join(root, "models/qwen3-vl-8b", LLAMA_PROJECTOR),
  };
}

export function cpuCacheFailures(cacheText: string): string[] {
  const failures: string[] = [];
  if (!/GGML_CPU:BOOL=ON/.test(cacheText)) failures.push("GGML_CPU is not ON");
  for (const flag of GPU_CACHE_FLAGS) {
    if (!new RegExp(`${flag}:BOOL=OFF`).test(cacheText)) failures.push(`${flag} is not OFF`);
  }
  return failures;
}

export function linkedGpuLibraries(lddText: string): string[] {
  return lddText.split("\n").filter((line) => /libggml-(cuda|vulkan|hip|metal|sycl|opencl)/i.test(line) || /libcuda|libvulkan/i.test(line));
}

export function sha256File(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(path);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

let cached: RuntimeInspection | undefined;

export function clearRuntimeInspectionCache(): void {
  cached = undefined;
}

/**
 * Confirms the CPU build, the official file sizes and hashes, and that --list-devices sees no GPU.
 * Does not load the model weights into llama.cpp.
 */
export async function inspectLlamaRuntime(root = PROJECT_ROOT): Promise<RuntimeInspection> {
  if (cached && root === PROJECT_ROOT) return cached;
  const paths = llamaPaths(root);
  if (!existsSync(paths.binary) || !existsSync(paths.cache)) {
    return { state: "runtime_unavailable", detail: "The CPU llama-mtmd-cli build is not present." };
  }
  const cache = readFileSync(paths.cache, "utf8");
  const cacheFailures = cpuCacheFailures(cache);
  if (cacheFailures.length > 0) {
    return { state: "cpu_verification_failed", detail: cacheFailures.join("; ") };
  }
  const linked = spawnSync("ldd", [paths.binary], { encoding: "utf8" });
  if (linked.status !== 0) return { state: "runtime_unavailable", detail: "ldd could not read the llama-mtmd-cli binary." };
  if (!linked.stdout.includes("libggml-cpu")) return { state: "cpu_verification_failed", detail: "The binary is not linked to the CPU backend." };
  const gpuLibs = linkedGpuLibraries(linked.stdout);
  if (gpuLibs.length > 0) return { state: "cpu_verification_failed", detail: "A GPU library is linked." };
  const devices = spawnSync(paths.binary, ["--list-devices"], { encoding: "utf8", timeout: 20_000 });
  const deviceText = `${devices.stdout}\n${devices.stderr}`;
  if (devices.status !== 0 || !/Available devices:\s*\n\(none\)/.test(deviceText) && !deviceText.includes("(none)")) {
    return { state: "cpu_verification_failed", detail: "The runtime reported a usable device or could not list devices." };
  }
  if (!existsSync(paths.model) || !existsSync(paths.projector)) {
    return { state: "model_unavailable", detail: "The model or projector file is missing." };
  }
  const modelStat = statSync(paths.model);
  const projectorStat = statSync(paths.projector);
  if (modelStat.size !== EXPECTED_MODEL.bytes) return { state: "hash_mismatch", detail: "The model file size does not match the verified checkpoint." };
  if (projectorStat.size !== EXPECTED_PROJECTOR.bytes) return { state: "projector_mismatch", detail: "The projector file size does not match the verified checkpoint." };
  const modelHash = await sha256File(paths.model);
  if (modelHash !== EXPECTED_MODEL.sha256) return { state: "hash_mismatch", detail: "The model SHA-256 does not match the verified checkpoint." };
  const projectorHash = await sha256File(paths.projector);
  if (projectorHash !== EXPECTED_PROJECTOR.sha256) return { state: "projector_mismatch", detail: "The projector SHA-256 does not match the verified checkpoint." };
  const inspection = { state: "available" as const, detail: `CPU-only Qwen3-VL-8B revision ${LLAMA_REVISION}.` };
  if (root === PROJECT_ROOT) cached = inspection;
  return inspection;
}
