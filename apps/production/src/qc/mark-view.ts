import { decodePng, encodeRgbPng } from "../image/png.ts";

/** Screen sides are the viewer's sides of the displayed image. They are not anatomical left and right. */
export const SCREEN_SIDES = {
  screenLeft: "Screen-left is the left side of the displayed image from the viewer.",
  screenRight: "Screen-right is the right side of the displayed image from the viewer.",
  anatomical: "The character's own left and right are not screen-left and screen-right.",
} as const;

export type ScreenSide = "screen-left" | "screen-right" | "both" | "absent" | "unclear";

export function viewerSide(x: number, width: number): "screen-left" | "screen-right" {
  return x < width / 2 ? "screen-left" : "screen-right";
}

function pixelsOf(png: Buffer): { width: number; height: number; rgb: Uint8Array } {
  const decoded = decodePng(png);
  return { width: decoded.width, height: decoded.height, rgb: decoded.rgb };
}

function encodePixels(width: number, height: number, rgb: Uint8Array): Buffer {
  return encodeRgbPng(width, height, (x, y) => {
    const index = (y * width + x) * 3;
    return [rgb[index] ?? 0, rgb[index + 1] ?? 0, rgb[index + 2] ?? 0];
  });
}

export function flipHorizontal(png: Buffer): Buffer {
  const { width, height, rgb } = pixelsOf(png);
  const next = new Uint8Array(rgb.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 3;
      const to = (y * width + (width - 1 - x)) * 3;
      next[to] = rgb[from] ?? 0;
      next[to + 1] = rgb[from + 1] ?? 0;
      next[to + 2] = rgb[from + 2] ?? 0;
    }
  }
  return encodePixels(width, height, next);
}

export function rotateQuarter(png: Buffer): Buffer {
  const { width, height, rgb } = pixelsOf(png);
  const next = new Uint8Array(rgb.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 3;
      const nx = height - 1 - y;
      const ny = x;
      const to = (ny * height + nx) * 3;
      next[to] = rgb[from] ?? 0;
      next[to + 1] = rgb[from + 1] ?? 0;
      next[to + 2] = rgb[from + 2] ?? 0;
    }
  }
  return encodePixels(height, width, next);
}

/**
 * Dark pixels in the cheek band only. Eyes and hair sit outside that band.
 * A handful of pixels is unclear rather than a side.
 */
export function describeCheekMark(png: Buffer): ScreenSide {
  const { width, height, rgb } = pixelsOf(png);
  const y0 = Math.floor(height * 0.38);
  const y1 = Math.floor(height * 0.45);
  let left = 0;
  let right = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = 0; x < width; x++) {
      const index = (y * width + x) * 3;
      const r = rgb[index] ?? 255;
      const g = rgb[index + 1] ?? 255;
      const b = rgb[index + 2] ?? 255;
      if (r < 45 && g < 45 && b < 45) {
        if (viewerSide(x, width) === "screen-left") left += 1;
        else right += 1;
      }
    }
  }
  const total = left + right;
  if (total === 0) return "absent";
  if (total < 20) return "unclear";
  if (left >= 20 && right >= 20) return "both";
  return left > right ? "screen-left" : "screen-right";
}

export function compareMarkSides(reviewed: ScreenSide, reference: ScreenSide): "pass" | "fail" | "not_visible" {
  if (reviewed === "unclear" || reference === "unclear") return "not_visible";
  return reviewed === reference ? "pass" : "fail";
}

function scale2(width: number, height: number, rgb: Uint8Array): Buffer {
  return encodeRgbPng(width * 2, height * 2, (x, y) => {
    const sx = Math.min(width - 1, Math.floor(x / 2));
    const sy = Math.min(height - 1, Math.floor(y / 2));
    const index = (sy * width + sx) * 3;
    return [rgb[index] ?? 0, rgb[index + 1] ?? 0, rgb[index + 2] ?? 0];
  });
}

/** Viewer-left and viewer-right halves of the upper portrait, enlarged on CPU. */
export function faceHalves(png: Buffer): { left: Buffer; right: Buffer } {
  const { width, height, rgb } = pixelsOf(png);
  const x0 = Math.floor(width * 0.2);
  const x1 = Math.floor(width * 0.8);
  const y0 = Math.floor(height * 0.08);
  const y1 = Math.floor(height * 0.5);
  const cropWidth = Math.max(2, x1 - x0);
  const cropHeight = Math.max(2, y1 - y0);
  const mid = Math.floor(cropWidth / 2);
  const take = (start: number, span: number) => {
    const rgbOut = new Uint8Array(span * cropHeight * 3);
    for (let y = 0; y < cropHeight; y++) {
      for (let x = 0; x < span; x++) {
        const from = ((y0 + y) * width + (x0 + start + x)) * 3;
        const to = (y * span + x) * 3;
        rgbOut[to] = rgb[from] ?? 0;
        rgbOut[to + 1] = rgb[from + 1] ?? 0;
        rgbOut[to + 2] = rgb[from + 2] ?? 0;
      }
    }
    return scale2(span, cropHeight, rgbOut);
  };
  return { left: take(0, mid), right: take(mid, cropWidth - mid) };
}

/** One enlarged face image: viewer-left half, a white gap, then viewer-right half. */
export function stitchedFace(png: Buffer): Buffer {
  const halves = faceHalves(png);
  const left = decodePng(halves.left);
  const right = decodePng(halves.right);
  const gap = 8;
  const height = Math.max(left.height, right.height);
  const width = left.width + gap + right.width;
  return encodeRgbPng(width, height, (x, y) => {
    const source = x < left.width ? left : x >= left.width + gap ? right : undefined;
    if (!source || y >= source.height) return [255, 255, 255];
    const sx = source === left ? x : x - left.width - gap;
    const index = (y * source.width + sx) * 3;
    return [source.rgb[index] ?? 255, source.rgb[index + 1] ?? 255, source.rgb[index + 2] ?? 255];
  });
}
