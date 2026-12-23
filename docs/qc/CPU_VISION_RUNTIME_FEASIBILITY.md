# CPU vision runtime feasibility

Date: 2026-12-14

Account: `harsha.vardhan` (uid 1009, gid 1010, groups 1010 and 65534)

Decision: **stop before runtime execution.** The installed `qwen3-vl:8b` weights are not readable by this account, and no separate CPU-only process can be shown to load them without privilege escalation, a second download, or the shared Ollama service. None of those options is allowed.

This investigation did not start a model, did not call `/api/chat` or `/api/generate`, did not restart Ollama, and did not use `sudo`.

## Verified facts

### Ollama installation

- Client and server version: `0.40.2`.
- Server process: pid 1809, user `ollama`, command `/usr/local/bin/ollama serve`.
- Listen address: `127.0.0.1:11434` only.
- Unit file: `/etc/systemd/system/ollama.service`.
- `ExecStart=/usr/local/bin/ollama serve`.
- `User=ollama`, `Group=ollama`.
- The unit `Environment` line sets `PATH` only. It does not set `OLLAMA_LLM_LIBRARY`, `CUDA_VISIBLE_DEVICES`, or a CPU thread cap.
- There is no user-level `ollama.service`.
- `ollama ps` was empty. The vision model was not loaded at inspection time.
- `/proc/1809/environ` is not readable by this account, so the live process environment was not inspected.

### Model registration

`ollama list` and `GET http://127.0.0.1:11434/api/tags` both show `qwen3-vl:8b`.

| Field | Value |
|---|---|
| Name | `qwen3-vl:8b` |
| Id / short digest | `9cf69da2b16d` |
| Digest | `9cf69da2b16d097f7def535917c4b55a95d6c7ee5700eb69ab86b01b3cfca487` |
| Size | 6,190,971,699 bytes (listed as 6.2 GB) |
| Modified | `2026-12-14T11:18:30Z` |
| Architecture | `qwen3vl` |
| Parameters | 8.2B |
| Quantization | `Q4_K_M` |
| Context | 262144 |
| Format | GGUF |
| Runner | `llamacpp` |
| Families | `qwen3vl`, `clip` |
| Parent | `dhiltgen/qwen3-vl:8b-thinking-q4_K_M-llamacpp` |
| Capabilities | `completion`, `vision`, `tools`, `thinking` |
| Projector | clip, 576.39M parameters |
| Requires | Ollama `0.30.0` or newer |

`ollama show --modelfile` names two local blobs and does not point at a remote model:

- `/usr/share/ollama/.ollama/models/blobs/sha256-9c3e4853af40205c11b5d1000dfcf08e96454adfd872e48b934cd67d59ec3097`
- `/usr/share/ollama/.ollama/models/blobs/sha256-9a42417378dd18094b163f529239c42636ef487932f220d8763ab923e6a8a3cb`

The template is `{{ .Prompt }}`. Renderer and parser are `qwen3-vl-thinking`.

### Weight access

| Path | Result |
|---|---|
| `/usr/share/ollama` | exists, mode `750`, owner `ollama:ollama` (uid 997, gid 997) |
| `/usr/share/ollama/.ollama` | `Permission denied` |
| `.../models` | `Permission denied` |
| `.../models/blobs` | `Permission denied` |
| both named blob files | `Permission denied` |
| `.../models/manifests` | `Permission denied` |

`namei -l` stops at `/usr/share/ollama` (`drwxr-x--- ollama ollama`). This account is not in group `ollama`.

`sudo -n -u ollama true` returns `sudo: a password is required`. Privilege escalation was not attempted.

The blob paths are therefore names reported by the Ollama client. This account cannot confirm the files exist, their sizes, or their mode bits.

### Machine capacity

- CPU threads: 96 (`nproc`).
- Memory: 354 GiB total, about 311 GiB available at inspection time. Swap is 0.
- No `llama-server`, `llama-cli`, or `llama-mtmd-cli` on `PATH`.
- Python modules `torch` and `llama_cpp` are not installed.

### GPUs, observed only

`nvidia-smi --query-gpu` was a read-only query. No CUDA context was created by this task.

| Index | Name | Memory used | Memory total | Utilization |
|---|---|---|---|---|
| 0 | NVIDIA RTX PRO 6000 Blackwell Server Edition | 12095 MiB | 97887 MiB | 0% |
| 1 | NVIDIA RTX PRO 6000 Blackwell Server Edition | 0 MiB | 97887 MiB | 0% |

Device nodes are world-accessible:

- `/dev/nvidia0` mode `crw-rw-rw-`
- `/dev/nvidia1` mode `crw-rw-rw-`
- `/dev/nvidiactl` mode `crw-rw-rw-`
- `/dev/nvidia-uvm` mode `crw-rw-rw-`

Any process this account starts can open those devices. Hiding them requires a verified runtime switch, not an assumption that an environment variable is enough.

### CPU-only controls found in the binary

Strings in `/usr/local/bin/ollama` include `OLLAMA_LLM_LIBRARY`, `libggml-cpu`, `libggml-cuda.so`, `libggml-vulkan.so`, `CUDA_VISIBLE_DEVICES`, and `OLLAMA_VULKAN`. A request field `num_gpu` exists in JSON. The binary text says Jetson detection can be overridden with `OLLAMA_LLM_LIBRARY`.

These strings show that more than one backend is compiled in. They do **not** prove that a particular variable forces CPU-only execution for `qwen3-vl:8b` on version 0.40.2, or that a failed CPU load cannot fall back to CUDA. That can only be proven by starting a process and watching which device it uses. That start was not performed.

## Assumptions, not facts

- The two blob names are the language-model and vision-projector weights. The client printed them. Their byte sizes were not readable.
- Setting `OLLAMA_LLM_LIBRARY=cpu` might select the CPU backend. This was not tested, and the binary also contains CUDA and Vulkan backends.
- Clearing `CUDA_VISIBLE_DEVICES` is not treated as a CPU-only guarantee. The device nodes remain openable, and this Ollama build was not shown to honor that variable before GPU initialization.
- A second `ollama serve` run as user `ollama` could read the same model directory. This account cannot become that user.

## Isolation options considered

| Option | Result |
|---|---|
| Second Ollama process as this user, `OLLAMA_MODELS` pointed at the existing store | Impossible. The store is mode 750 and this user cannot read it. |
| Second Ollama process as user `ollama` | Requires `sudo` or the `ollama` account. Password is required. Not attempted. |
| Copy the 6.2 GB blobs into a private directory | Forbidden unless approved, and impossible here because the blobs are unreadable. |
| Download `qwen3-vl:8b` again into this user's Ollama home | Forbidden. |
| Use the shared `127.0.0.1:11434` endpoint for a vision request | Forbidden. That service has no CPU-only setting in its unit file, and its process environment could not be read. |
| llama.cpp or PyTorch on CPU | Those libraries are not installed, and they would still need the unreadable weights. |
| Change ownership or mode of `/usr/share/ollama` | Forbidden. It would also be a broad permission change. |

## Blocker

Safe CPU-only isolation is not possible for this account.

1. The weights are owned by `ollama:ollama` and the parent directory mode `750` denies this user.
2. Non-interactive `sudo` is unavailable, and `sudo` was not used.
3. No other local CPU vision runtime is installed that can open those weights.
4. GPU device nodes are world-accessible, so a process that could read the weights would still need a proven CPU-only switch before the model is loaded. That proof cannot be collected until weight access exists.
5. The shared Ollama service is the only process that can currently see the model, and it is not configured, or verified, as CPU-only.

## What was not done

- No model load.
- No `/api/chat`, `/api/generate`, or image inference.
- No second Ollama process.
- No change to `ollama.service`, CUDA configuration, or file ownership.
- No copy or download of weights.
- No EROS code change. `semanticReviewAvailable()` remains false.
- No production asset, approval, ledger, or provider change.
- Semantic production eligibility was not enabled.

## Recommended next step, requiring an administrator

An administrator, not this task, would need to provide a read-only path to the existing blobs for a dedicated local user, without making `/usr/share/ollama` world-readable and without copying the weights unless that copy is explicitly approved.

After that access exists, a separate `ollama serve` could be considered only if all of the following are shown before the model is loaded:

- bind address `127.0.0.1` and a port other than 11434
- a version-verified CPU backend setting, checked against this 0.40.2 binary
- GPU 0 and GPU 1 memory unchanged across process start
- refusal to start if that CPU-only proof fails
- no automatic download and no fallback to the shared service or a paid API

Until that access and proof exist, EROS semantic review stays unavailable and checklist items stay `not_visible`.
