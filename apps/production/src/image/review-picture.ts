import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fitInsideReviewPng, readJpegSize, readPngSize } from "./png.ts";

/** v2multi production/rules/qc-pictures.ts QC_PICTURES */
export const QC_PICTURES = {
  keyPx: 768,
  refPx: 512,
  facePx: 512,
} as const;

export type ReviewPictureFormat = "jpeg" | "png";

export interface ReviewPictureBytes {
  bytes: Buffer;
  mimeType: "image/jpeg" | "image/png";
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  thumbnailed: boolean;
  maxEdgePx: number;
}

function originalSize(bytes: Buffer): { width: number; height: number } {
  const png = readPngSize(bytes);
  if (png) return png;
  const jpeg = readJpegSize(bytes);
  if (jpeg) return jpeg;
  throw new Error("Cannot size image for QC review copy.");
}

function ffmpegFitJpeg(bytes: Buffer, maxPx: number): Buffer {
  const dir = mkdtempSync(join(tmpdir(), "eros-qc-thumb-"));
  const inputPath = join(dir, "in");
  const outputPath = join(dir, "out.jpg");
  try {
    writeFileSync(inputPath, bytes);
    execFileSync(
      "ffmpeg",
      [
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        inputPath,
        "-frames:v",
        "1",
        "-vf",
        `scale='min(${maxPx},iw)':'min(${maxPx},ih)':force_original_aspect_ratio=decrease`,
        "-q:v",
        "3",
        outputPath,
      ],
      { timeout: 60_000 },
    );
    return readFileSync(outputPath);
  } finally {
    for (const path of [inputPath, outputPath]) {
      try {
        unlinkSync(path);
      } catch {
        // ignore
      }
    }
  }
}

/**
 * Fit inside maxPx on the longest edge (v2multi ref/key policy). Prefer JPEG via ffmpeg; PNG fallback.
 */
export function fitInsideReviewPicture(bytes: Buffer, maxPx: number, prefer: ReviewPictureFormat = "jpeg"): ReviewPictureBytes {
  const { width: originalWidth, height: originalHeight } = originalSize(bytes);
  const needsScale = originalWidth > maxPx || originalHeight > maxPx;
  if (prefer === "jpeg") {
    try {
      const jpeg = ffmpegFitJpeg(bytes, maxPx);
      const sized = readJpegSize(jpeg);
      if (!sized) throw new Error("ffmpeg JPEG missing size.");
      return {
        bytes: jpeg,
        mimeType: "image/jpeg",
        width: sized.width,
        height: sized.height,
        originalWidth,
        originalHeight,
        thumbnailed: needsScale,
        maxEdgePx: maxPx,
      };
    } catch {
      // fall through to PNG
    }
  }
  const thumb = fitInsideReviewPng(bytes, maxPx);
  return {
    bytes: thumb.png,
    mimeType: "image/png",
    width: thumb.width,
    height: thumb.height,
    originalWidth: thumb.originalWidth,
    originalHeight: thumb.originalHeight,
    thumbnailed: thumb.thumbnailed,
    maxEdgePx: maxPx,
  };
}

export function maxPxForQcPicture(role: "target" | "reference", label: string): number {
  if (label.startsWith("crop:")) return QC_PICTURES.facePx;
  return role === "reference" ? QC_PICTURES.refPx : QC_PICTURES.keyPx;
}