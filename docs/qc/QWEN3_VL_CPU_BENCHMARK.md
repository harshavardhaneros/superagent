# Qwen3-VL-8B CPU benchmark

Date: 2026-12-14

Runtime: llama.cpp `v1.1.1`, commit `1579b02545274244eb159d204218d8dfab37baf0`, built with the CPU backend only.

Model: `models/qwen3-vl-8b/Qwen3VL-8B-Instruct-Q4_K_M.gguf` plus `mmproj-Qwen3VL-8B-Instruct-Q8_0.gguf`.

Settings for every run: 8 threads, context 2048 or 4096, `-ngl 0`, `--fit off`, `--no-mmproj-offload`, `--no-op-offload`, `--no-kv-offload`. Images are synthetic PNGs under `runtime/llama-cpp-cpu/fixtures/`. They are not production assets.

GPU memory stayed at the baseline during every run: GPU 0 at 12095 MiB and GPU 1 at 0 MiB. The only compute process was unrelated pid 3247419 (`python`, 12082 MiB). The llama.cpp process did not map an NVIDIA device. The binary printed: `no usable GPU found` and `llama.cpp was compiled without GPU support`.

## Measured runs

| Run | Image | Context | Image tokens | Wall time | Peak RSS | Image encode | GPU mapped |
|---|---|---|---|---|---|---|---|
| Smoke | 128×160 | 2048 | max 256 | 5.253 s | 9,316,264 KiB (8.89 GiB) | 99 ms | no |
| Benchmark A | 128×160 | 4096 | min and max 1024 | 21.009 s | 10,222,440 KiB (9.75 GiB) | 8351 ms | no |
| Benchmark B | 256×320 | 4096 | min and max 1024 | 21.009 s | 10,222,868 KiB (9.75 GiB) | 8075 ms | no |

Wall time is the process lifetime measured by the Python runner. Image encode time is the `mtmd batch encoding done` line from llama.cpp. Peak RSS is `VmHWM` sampled about once a second, so it can miss a shorter spike.

Both benchmark images were described as a red square above a blue circle, which matches the synthetic drawing. The smoke run, with a lower image-token cap, said the same thing. That is one trivial scene, not a QC calibration.

## Not measured

- CPU utilization percent. The runs requested 8 of 96 threads. No `pidstat` sample was taken.
- First-token latency as a separate timer.
- Tokens per second. The CLI did not print an eval rate for these short JSON replies.
- Load time as a separate timer. Model load is inside the wall time. With the files already in the page cache, load was a small part of the 21 second runs. A cold-cache load was not measured.

## Practicality

A single review at the runtime’s recommended 1024 image tokens used about 10 GiB of RAM and about 21 seconds on 8 CPU threads. That is usable for an occasional semantic check on this machine. It is not a production-readiness result. The image set is two sizes of one drawing. Identity, costume, marks, eyeline, and text were not tested. Semantic production eligibility stays off.
