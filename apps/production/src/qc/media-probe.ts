import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { measureImage } from "./review.ts";

export interface MediaProbeResult {
  tool: "image_measurement" | "ffprobe" | "none";
  readable: boolean;
  width?: number;
  height?: number;
  durationSeconds?: number;
  codec?: string;
  evidence: string;
}

export function probeStillImage(bytes: Buffer, mimeType: string): MediaProbeResult {
  const measured = measureImage(bytes, mimeType);
  if (!measured.readable) {
    return { tool: "image_measurement", readable: false, evidence: measured.decodeNote ?? "Image is not readable." };
  }
  return {
    tool: "image_measurement",
    readable: true,
    width: measured.width,
    height: measured.height,
    evidence: `Decoded ${measured.width}x${measured.height} ${mimeType}; byte length ${measured.byteLength}.`,
  };
}

/** Uses ffprobe when available. Does not download or transcode. */
export function probeMediaFile(bytes: Buffer, mimeType: string): MediaProbeResult {
  if (mimeType.startsWith("image/") || mimeType === "image/png" || mimeType === "image/jpeg") {
    return probeStillImage(bytes, mimeType);
  }
  const ffprobe = spawnSync(process.platform === "win32" ? "where" : "which", ["ffprobe"], { encoding: "utf8" });
  if (ffprobe.status !== 0) {
    return { tool: "none", readable: false, evidence: "ffprobe is not installed; video integrity was not measured." };
  }
  const dir = mkdtempSync(join(tmpdir(), "eros-ffprobe-"));
  const path = join(dir, `probe.${mimeType.includes("webm") ? "webm" : "mp4"}`);
  try {
    writeFileSync(path, bytes);
    const result = spawnSync("ffprobe", [
      "-v", "error",
      "-select_streams", "v:0",
      "-show_entries", "stream=width,height,codec_name",
      "-show_entries", "format=duration",
      "-of", "json",
      path,
    ], { encoding: "utf8" });
    if (result.status !== 0) {
      return { tool: "ffprobe", readable: false, evidence: result.stderr?.slice(0, 200) || "ffprobe failed." };
    }
    const parsed = JSON.parse(result.stdout) as { streams?: Array<{ width?: number; height?: number; codec_name?: string }>; format?: { duration?: string } };
    const stream = parsed.streams?.[0];
    const duration = parsed.format?.duration ? Number(parsed.format.duration) : undefined;
    return {
      tool: "ffprobe",
      readable: Boolean(stream?.width && stream?.height),
      width: stream?.width,
      height: stream?.height,
      codec: stream?.codec_name,
      durationSeconds: Number.isFinite(duration) ? duration : undefined,
      evidence: `ffprobe: ${stream?.codec_name ?? "unknown"} ${stream?.width}x${stream?.height}${duration ? ` duration ${duration}s` : ""}.`,
    };
  } catch (error) {
    return { tool: "ffprobe", readable: false, evidence: error instanceof Error ? error.message : "ffprobe parse failed." };
  } finally {
    try {
      unlinkSync(path);
    } catch {
      /* best effort */
    }
  }
}