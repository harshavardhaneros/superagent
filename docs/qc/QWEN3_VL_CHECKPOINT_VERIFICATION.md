# Qwen3-VL-8B checkpoint verification

Date: 2026-12-14

Decision: the official Hugging Face GGUF repository provides a Q4_K_M language-model file and official vision projectors for the same model. Download those two files only. Do not use community repacks.

## Repository

| Field | Value |
|---|---|
| Owner | Qwen |
| Repository | `Qwen/Qwen3-VL-8B-Instruct-GGUF` |
| URL | https://huggingface.co/Qwen/Qwen3-VL-8B-Instruct-GGUF |
| Revision | `f982a07559d4a2f6c8744d840bf6fccab30eea96` |
| Revision date | 2025-11-01T03:21:00Z |
| Base model | `Qwen/Qwen3-VL-8B-Instruct` |
| Pipeline | `image-text-to-text` |
| License | Apache-2.0 |
| Download source | Hugging Face, that revision |

The revision is the current `main` commit returned by the Hugging Face model API. It is a README update on top of the uploaded GGUF files. The file listing at this revision contains the weights below.

## Official files at this revision

Sizes and SHA-256 values come from the Hugging Face tree API `lfs.oid` and `lfs.size` fields. They are the published LFS object ids, not hashes computed on this machine yet.

| File | Role | Quantization | Bytes | SHA-256 |
|---|---|---|---|---|
| `Qwen3VL-8B-Instruct-Q4_K_M.gguf` | language model | Q4_K_M | 5,027,784,800 | `67d1659bfe71b89d50b45a4ad1a9e5b997e5bb16ce5da66a6a6167abd569e9e2` |
| `mmproj-Qwen3VL-8B-Instruct-Q8_0.gguf` | vision projector | Q8_0 | 752,289,728 | `c6ba85508d82f42590e6eb77d5340369ab6fecf107a7561d809523d8aa5f3bfd` |
| `mmproj-Qwen3VL-8B-Instruct-F16.gguf` | vision projector | F16 | 1,159,029,824 | `ca524100ebf825c9a870db1c580d03879e0da0ab2541697e2458e64891cf9d38` |
| `Qwen3VL-8B-Instruct-Q8_0.gguf` | language model | Q8_0 | 8,709,519,456 | `0d264b3941185d00a74f75c4245521dae088ff1efc90ab8d1754e83f5844adb0` |
| `Qwen3VL-8B-Instruct-F16.gguf` | language model | F16 | 16,388,044,896 | `2715c1a097f1943fb88ad59c7c0e9288a7a50c84d60cf18c6227bd9a40520972` |

## Selected pair

- Language model: `Qwen3VL-8B-Instruct-Q4_K_M.gguf`
- Projector: `mmproj-Qwen3VL-8B-Instruct-Q8_0.gguf`

There is no Q4_K_M projector in the official repository. The README states that the vision encoder is published as F16 and Q8_0, and that language and vision precision may be mixed. Both projectors are in the same repository and revision as the Q4_K_M language model, and both declare the same base model. Q8_0 is the official quantized projector. F16 is not downloaded.

Community repositories (`bartowski`, `unsloth`) were not used.

## Architecture and runtime

From the official model card:

- Architecture is Qwen3-VL: interleaved MRoPE, DeepStack vision features, and a separate `mmproj` vision encoder.
- The card says these GGUF files work with llama.cpp, including CPU inference.
- The card tells users to build a current llama.cpp. Its example command is `llama-mtmd-cli -m <llm.gguf> --mmproj <mmproj.gguf> --image <file>`.
- The card links llama.cpp release `b6907` as an example. That tag is older than the current release. The build for this project uses the current ggml-org release and must still be checked for Qwen3-VL `mtmd` support before inference.
- Tokenizer and chat template are inside the GGUF. No separate tokenizer download is required for `llama-mtmd-cli`.
- Context can be 256K. A CPU smoke test must set a small context. The full context is not a CPU test setting.

## Disk

The root filesystem had about 159 GiB free before download. The selected pair is about 5.8 GiB. That fits. The F16 language model is not downloaded.

## What this document does not claim

Local SHA-256 checks happen after the download finishes. A matching published LFS id is the expected result. Inference compatibility is not claimed until the CPU-only llama.cpp build loads both files.
