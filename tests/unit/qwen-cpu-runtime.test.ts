import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { createHash } from "node:crypto";
import { needsLocalData } from "../helpers/local-data.ts";

const project = new URL("../../", import.meta.url).pathname;

function runtime(name: string): string {
  return join(project, "runtime/llama-cpp-cpu", name);
}

function run(script: string, args: string[]) {
  return spawnSync("python3", [script, ...args], { encoding: "utf8" });
}

test("the checkpoint note names the official Q4_K_M pair and Apache license", needsLocalData("runtime/llama-cpp-cpu"), () => {
  const text = readFileSync(join(project, "docs/qc/QWEN3_VL_CHECKPOINT_VERIFICATION.md"), "utf8");
  assert.match(text, /https:\/\/huggingface\.co\/Qwen\/Qwen3-VL-8B-Instruct-GGUF/);
  assert.match(text, /Qwen3VL-8B-Instruct-Q4_K_M\.gguf/);
  assert.match(text, /mmproj-Qwen3VL-8B-Instruct-Q8_0\.gguf/);
  assert.match(text, /67d1659bfe71b89d50b45a4ad1a9e5b997e5bb16ce5da66a6a6167abd569e9e2/);
  assert.match(text, /c6ba85508d82f42590e6eb77d5340369ab6fecf107a7561d809523d8aa5f3bfd/);
  assert.match(text, /Apache-2\.0/);
  assert.match(text, /were not used/);
});

test("checkpoint verification rejects a missing projector and a short file", needsLocalData("runtime/llama-cpp-cpu"), () => {
  const directory = mkdtempSync(join(tmpdir(), "eros-checkpoint-"));
  writeFileSync(join(directory, "Qwen3VL-8B-Instruct-Q4_K_M.gguf"), "not-the-model");
  const missing = run(runtime("verify-checkpoint.py"), [directory]);
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /mmproj-Qwen3VL-8B-Instruct-Q8_0\.gguf is missing/);
  assert.match(missing.stderr, /has 13 bytes/);
});

test("checkpoint verification accepts files that match a supplied size and hash", needsLocalData("runtime/llama-cpp-cpu"), () => {
  const directory = mkdtempSync(join(tmpdir(), "eros-checkpoint-ok-"));
  const body = Buffer.from("checkpoint-ok");
  writeFileSync(join(directory, "model.gguf"), body);
  writeFileSync(join(directory, "mmproj.gguf"), body);
  const digest = createHash("sha256").update(body).digest("hex");
  const checker = `
import importlib.util, json
spec = importlib.util.spec_from_file_location("checkpoint", ${JSON.stringify(runtime("verify-checkpoint.py"))})
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
expected = {
  "model.gguf": {"bytes": ${body.length}, "sha256": ${JSON.stringify(digest)}, "role": "language-model", "quantization": "Q4_K_M"},
  "mmproj.gguf": {"bytes": ${body.length}, "sha256": ${JSON.stringify(digest)}, "role": "mmproj", "quantization": "Q8_0"},
}
problems = module.verify_directory(${JSON.stringify(directory)}, expected)
print(json.dumps(problems))
`;
  const hashed = spawnSync("python3", ["-c", checker], { encoding: "utf8" });
  assert.equal(hashed.status, 0, hashed.stderr);
  assert.equal(hashed.stdout.trim(), "[]");
});

test("a CUDA-enabled cache or a missing executable is refused", needsLocalData("runtime/llama-cpp-cpu"), () => {
  const directory = mkdtempSync(join(tmpdir(), "eros-cpu-runtime-"));
  const build = join(directory, "build");
  const bin = join(build, "bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(build, "CMakeCache.txt"), [
    "GGML_CPU:BOOL=ON",
    "GGML_CUDA:BOOL=ON",
    "GGML_VULKAN:BOOL=OFF",
    "GGML_HIP:BOOL=OFF",
    "GGML_METAL:BOOL=OFF",
    "GGML_SYCL:BOOL=OFF",
    "GGML_OPENCL:BOOL=OFF",
    "GGML_MUSA:BOOL=OFF",
    "GGML_RPC:BOOL=OFF",
  ].join("\n"));
  const binary = join(bin, "llama-mtmd-cli");
  writeFileSync(binary, "#!/bin/sh\nexit 0\n");
  chmodSync(binary, 0o755);
  const refused = run(runtime("verify-cpu-only.py"), [join(build, "CMakeCache.txt"), binary]);
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /GGML_CUDA is ON/);
  const missing = run(runtime("verify-cpu-only.py"), [join(build, "CMakeCache.txt"), join(bin, "missing")]);
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /llama-mtmd-cli is missing/);
});

test("review parsing rejects empty, malformed, and low-evidence replies", needsLocalData("runtime/llama-cpp-cpu"), () => {
  const directory = mkdtempSync(join(tmpdir(), "eros-parse-review-"));
  const cases: Array<[string, RegExp]> = [
    ["", /empty/i],
    ["timeout while loading", /timed out/i],
    ["this is not json", /not JSON/i],
    ['{"description": "A red square on white.", "confidence": 2}', /confidence/i],
    ['{"description": "hi", "confidence": 0.4}', /visual description/i],
  ];
  for (const [body, pattern] of cases) {
    const file = join(directory, `case-${cases.indexOf([body, pattern])}.txt`);
    writeFileSync(file, body);
    const result = run(runtime("parse-review.py"), [file]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, pattern);
  }
  const ok = join(directory, "ok.txt");
  writeFileSync(ok, 'prefix {"description": "A red square on a white field.", "confidence": 0.4}');
  const parsed = run(runtime("parse-review.py"), [ok]);
  assert.equal(parsed.status, 0);
  assert.match(parsed.stdout, /red square/);
});
