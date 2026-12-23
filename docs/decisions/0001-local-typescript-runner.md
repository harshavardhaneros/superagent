# Decision 0001 — Local TypeScript runner

Date: 2026-12-14

The Eros reference archives are TypeScript monorepos with Zod contracts, a filesystem working copy, and a Gemini image client. This pipeline follows that language so a later merge into the shared backend is mechanical.

Node 22 runs the TypeScript directly. Zod validates fixtures and records. No LangGraph or other orchestration library is included: the workflows are short, capped, and testable as functions.

The live image call uses `fetch` against the Interactions API documented on 14 December 2026. The archive’s `generateContent` client and its default model id were not copied.

Images stay on the local filesystem behind `FileAssetStore` until Asset Manager exists.

Paid calls are impossible unless `NANO_BANANA_ALLOW_PAID=true` and the CLI flag `--confirm-paid` are both present, and the local ledger is under `NANO_BANANA_MAX_CALLS`.
