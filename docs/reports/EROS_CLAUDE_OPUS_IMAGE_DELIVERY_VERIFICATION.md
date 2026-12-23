# Claude Opus image delivery — verification

**Date:** 2026-12-17

---

## v2multi policy (**SOURCE** `.reference/v2multi/.../rules/qc-pictures.ts`)

| Role | Max fit (long edge / box) | Format |
|------|---------------------------|--------|
| Still / key frame | **768 px** (`key_px`) | JPEG q:v 3 via ffmpeg |
| Reference | **512 px** inside 512×512 (`ref_px`) | JPEG |
| Pairs / crops | **512 px** | JPEG |

References are never sent as full originals in production MCP.

---

## EROS implementation (this change)

| Component | Path | Label |
|-----------|------|--------|
| Policy constants | `src/image/review-picture.ts` `QC_PICTURES` | **SOURCE** |
| ffmpeg fit | same file `fitInsideReviewPicture` | **RUNTIME** (`/usr/bin/ffmpeg` 4.4.2) |
| Packet images (refs + target + face crops) | `src/qc/get-qc-packet-for-asset.ts` `collectQcPacketImages` | **SOURCE** |
| MCP `get_qc_picture` | `src/mcp/eros-qc-mcp.ts` | **SOURCE** |
| Agent instructions | `plugin/eros/agents/qc-reviewer.md` | **SOURCE** |

### Delivery per picture index

| Picture | `max_edge_px` | MIME |
|---------|---------------|------|
| Reference | 512 | `image/jpeg` |
| Target whole | 768 | `image/jpeg` |
| `crop:screen-left-face` / `crop:screen-right-face` | 512 | `image/jpeg` |

Face crops use `faceHalves` + 2× upscale (**SOURCE** `mark-view.ts`), then JPEG fit.

**Removed:** 128 px PNG thumbs (pilot limitation).

### Example (THE_LAST_LETTER expression asset) — **DRY_RUN**

Target 864×1152 → review JPEG ~60 KB at 768 px; face crops ~19–23 KB at 512 px; references ~25–29 KB each.

---

## MCP / inline limits

- `get_qc_packet` returns **metadata only** + `fetch_with: get_qc_picture` (**SOURCE**).
- Per-picture JSON stays well under prior ~500 KB packet cap (**TEST** `review-picture.test.ts`, **DRY_RUN** batch).

`sha256` in MCP responses remains the **full stored asset** hash, not the review copy.

---

## Tests

| Test | Result |
|------|--------|
| `tests/unit/review-picture.test.ts` | **TEST** passed |
| `tests/unit/mcp-qc-tools.test.ts` | **TEST** passed |
| Full batch dry-run picture encoding (74 assets) | **DRY_RUN** passed |

---

## Not claimed

- **LIVE** Claude visual judgment (no paid calls in this task).
- Parity with Studio 1024 px preview (v2multi may use preview when thumb missing; EROS uses on-disk PNG/JPEG + ffmpeg).