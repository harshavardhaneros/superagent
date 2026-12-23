# EROS Claude MCP image delivery fix

**Date:** 2026-12-17

## Original problem

`get_qc_picture` returned a **single text** content block: JSON including `data_base64`. Claude Code’s vision path expects MCP **`ImageContent`** (`type: "image"`, `data`, `mimeType`) per `@modelcontextprotocol/sdk`. The TLL Arjun/Kavya re-QC reviewer reported images “not rendered” after seven successful tool calls (`qcsub_1797505136801_ast_d305`, `qcsub_1797505171558_ast_661f`).

`get_qc_packet` correctly lists `pictures[]` with indices only (no embedded pixels).

## Corrected MCP response

**File:** `src/mcp/eros-qc-mcp.ts`

- `buildGetQcPictureContent(pictureIndex, img)` returns:
  1. `type: "text"` — JSON metadata (`delivery: "mcp_image_content"`, role, label, asset_id, sha256, display dimensions, **no** inline base64 field).
  2. `type: "image"` — JPEG bytes as base64 in `data`, `mimeType` from `thumbPictureMeta()` / `fitInsideReviewPicture()`.

Sizing policy unchanged (v2multi): target max **768 px**, references and crops max **512 px**, JPEG via existing ffmpeg pipeline in `src/image/review-picture.ts`.

Agent instructions updated in `plugin/eros/agents/qc-reviewer.md`.

## Verification (protocol-level, simulated)

**Tests:** `tests/unit/mcp-qc-picture-content.test.ts`, `tests/unit/mcp-qc-tools.test.ts`

| Check | Result |
| --- | --- |
| Response includes `image` content block | Asserted |
| Target role present in packet + collect | Asserted via fixtures |
| Reference images in packet indices | Asserted |
| Face crops (when PNG splittable) | Exercised by `collectQcPacketImages` on PNG fixtures |
| Labels / roles preserved in text metadata | Asserted |
| No generation prompt in packet | `saw_generation_prompt: false` |
| Base64 not duplicated inside text JSON | `data_base64` omitted from metadata object |

Missing/stale packet still returns JSON **refused** text with `isError: true` (unchanged).

## Remaining live verification limitation

**Not performed (per no-spend mandate):** A live Claude Opus 5.5 session was not run to confirm the client renders MCP image blocks in the qc-reviewer agent loop. Protocol-level tests prove the tool result shape; end-to-end vision readiness requires a **separately authorized** paid smoke review.