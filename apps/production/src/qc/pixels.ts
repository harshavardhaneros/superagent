import { colourStats, decodePng, encodeRgbPng, type DecodedImage } from "../image/png.ts";

export interface PortraitMetrics {
  skinPixels: number;
  people: number;
  moleRight: number;
  moleLeft: number;
  hairLeft: number;
  hairRight: number;
  cheek: { r: number; g: number; b: number } | null;
  eyeY: number | null;
  eyeOpen: number | null;
  iris: { r: number; g: number; b: number } | null;
  mouthDark: number | null;
  chinY: number | null;
}

export interface FaceCrop {
  label: string;
  bounds: { x: number; y: number; width: number; height: number };
  bytes: Buffer;
}

function lum(rgb: Uint8Array, index: number): number {
  return 0.2126 * rgb[index]! + 0.7152 * rgb[index + 1]! + 0.0722 * rgb[index + 2]!;
}

function skin(rgb: Uint8Array, index: number): boolean {
  const r = rgb[index]!;
  const g = rgb[index + 1]!;
  const b = rgb[index + 2]!;
  const y = lum(rgb, index);
  return r > 80 && g > 45 && b > 30 && r > b + 12 && r > g * 0.82 && y > 55 && y < 210;
}

export function measurePortrait(image: DecodedImage): PortraitMetrics {
  const { width, height, rgb } = image;
  const step = 4;
  const maskW = Math.ceil(width / step);
  const maskH = Math.ceil(height / step);
  const mask = new Uint8Array(maskW * maskH);
  let skinPixels = 0;
  let chin = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = (y * width + x) * 3;
      if (!skin(rgb, index)) continue;
      skinPixels += 1;
      chin = Math.max(chin, y);
      mask[Math.floor(y / step) * maskW + Math.floor(x / step)] = 1;
    }
  }
  const people = countPeople(mask, maskW, maskH, Math.floor((width * height * 0.015) / (step * step)));
  const moleRight = darkCheek(image, 0.56, 0.74, 0.4, 0.56);
  const moleLeft = darkCheek(image, 0.26, 0.44, 0.4, 0.56);
  const hairLeft = hairCount(image, 0.12, 0.46);
  const hairRight = hairCount(image, 0.54, 0.88);
  return {
    skinPixels,
    people,
    moleRight,
    moleLeft,
    hairLeft,
    hairRight,
    cheek: cheekMean(image),
    eyeY: eyePosition(image),
    eyeOpen: eyeOpenness(image),
    iris: irisMean(image),
    mouthDark: mouthDarkness(image),
    chinY: chin < 0 ? null : chin / height,
  };
}

function countPeople(mask: Uint8Array, width: number, height: number, minArea: number): number {
  const seen = new Uint8Array(mask.length);
  let people = 0;
  const stack: number[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    let area = 0;
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const current = stack.pop()!;
      area += 1;
      const x = current % width;
      const y = Math.floor(current / width);
      const neighbours = [x > 0 ? current - 1 : -1, x + 1 < width ? current + 1 : -1, y > 0 ? current - width : -1, y + 1 < height ? current + width : -1];
      for (const next of neighbours) {
        if (next < 0 || seen[next] || !mask[next]) continue;
        seen[next] = 1;
        stack.push(next);
      }
    }
    if (area >= minArea) people += 1;
  }
  return people;
}

function darkCheek(image: DecodedImage, x0: number, x1: number, y0: number, y1: number): number {
  const values: number[] = [];
  for (let y = Math.floor(image.height * y0); y < Math.floor(image.height * y1); y++) {
    for (let x = Math.floor(image.width * x0); x < Math.floor(image.width * x1); x++) {
      const index = (y * image.width + x) * 3;
      if (skin(image.rgb, index)) values.push(lum(image.rgb, index));
    }
  }
  if (values.length < 10) return 0;
  values.sort((a, b) => a - b);
  const median = values[Math.floor(values.length / 2)]!;
  let dark = 0;
  for (let y = Math.floor(image.height * y0); y < Math.floor(image.height * y1); y++) {
    for (let x = Math.floor(image.width * x0); x < Math.floor(image.width * x1); x++) {
      const index = (y * image.width + x) * 3;
      const yLum = lum(image.rgb, index);
      if (yLum < median - 28 && yLum > 12 && image.rgb[index]! < 110) dark += 1;
    }
  }
  return dark;
}

function hairCount(image: DecodedImage, x0: number, x1: number): number {
  let count = 0;
  for (let y = Math.floor(image.height * 0.08); y < Math.floor(image.height * 0.62); y++) {
    for (let x = Math.floor(image.width * x0); x < Math.floor(image.width * x1); x++) {
      const index = (y * image.width + x) * 3;
      if (lum(image.rgb, index) < 42) count += 1;
    }
  }
  return count;
}

function cheekMean(image: DecodedImage): { r: number; g: number; b: number } | null {
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let y = Math.floor(image.height * 0.46); y < Math.floor(image.height * 0.58); y++) {
    for (let x = Math.floor(image.width * 0.58); x < Math.floor(image.width * 0.7); x++) {
      const index = (y * image.width + x) * 3;
      if (!skin(image.rgb, index)) continue;
      r += image.rgb[index]!;
      g += image.rgb[index + 1]!;
      b += image.rgb[index + 2]!;
      n += 1;
    }
  }
  if (n < 8) return null;
  return { r: r / n, g: g / n, b: b / n };
}

function eyeWindows(image: DecodedImage): Array<{ x0: number; x1: number; y0: number; y1: number }> {
  const y0 = Math.floor(image.height * 0.32);
  const y1 = Math.floor(image.height * 0.46);
  return [
    { x0: Math.floor(image.width * 0.32), x1: Math.floor(image.width * 0.46), y0, y1 },
    { x0: Math.floor(image.width * 0.54), x1: Math.floor(image.width * 0.68), y0, y1 },
  ];
}

function eyePosition(image: DecodedImage): number | null {
  const positions: number[] = [];
  for (const window of eyeWindows(image)) {
    let best = 255;
    let bestRow = -1;
    for (let y = window.y0; y < window.y1; y++) {
      let total = 0;
      let n = 0;
      for (let x = window.x0; x < window.x1; x++) {
        total += lum(image.rgb, (y * image.width + x) * 3);
        n += 1;
      }
      const mean = total / Math.max(1, n);
      if (mean < best) {
        best = mean;
        bestRow = y;
      }
    }
    if (bestRow < 0 || best > 90) continue;
    positions.push((bestRow - window.y0) / Math.max(1, window.y1 - window.y0));
  }
  if (!positions.length) return null;
  return positions.reduce((sum, value) => sum + value, 0) / positions.length;
}

function eyeOpenness(image: DecodedImage): number | null {
  const fractions: number[] = [];
  for (const window of eyeWindows(image)) {
    let dark = 0;
    let n = 0;
    for (let y = window.y0; y < window.y1; y++) {
      for (let x = window.x0; x < window.x1; x++) {
        n += 1;
        if (lum(image.rgb, (y * image.width + x) * 3) < 70) dark += 1;
      }
    }
    if (n) fractions.push(dark / n);
  }
  if (!fractions.length) return null;
  return fractions.reduce((sum, value) => sum + value, 0) / fractions.length;
}

function irisMean(image: DecodedImage): { r: number; g: number; b: number } | null {
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (const window of eyeWindows(image)) {
    for (let y = window.y0; y < window.y1; y++) {
      for (let x = window.x0; x < window.x1; x++) {
        const index = (y * image.width + x) * 3;
        const yLum = lum(image.rgb, index);
        if (yLum > 25 && yLum < 80) {
          r += image.rgb[index]!;
          g += image.rgb[index + 1]!;
          b += image.rgb[index + 2]!;
          n += 1;
        }
      }
    }
  }
  if (n < 6) return null;
  return { r: r / n, g: g / n, b: b / n };
}

function mouthDarkness(image: DecodedImage): number | null {
  let dark = 0;
  let n = 0;
  for (let y = Math.floor(image.height * 0.58); y < Math.floor(image.height * 0.7); y++) {
    for (let x = Math.floor(image.width * 0.4); x < Math.floor(image.width * 0.6); x++) {
      n += 1;
      const index = (y * image.width + x) * 3;
      if (skin(image.rgb, index) && lum(image.rgb, index) < 80) dark += 1;
    }
  }
  return n ? dark / n : null;
}

export function colourDistance(a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }): number {
  return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
}

export function marginTextScore(image: DecodedImage): number {
  let peak = 0;
  const bands = [
    [0, Math.floor(image.height * 0.08)],
    [Math.floor(image.height * 0.92), image.height],
  ];
  for (const [y0, y1] of bands) {
    for (let y = y0!; y < y1!; y++) {
      let flips = 0;
      let previousDark: boolean | undefined;
      for (let x = 0; x < image.width; x++) {
        const dark = lum(image.rgb, (y * image.width + x) * 3) < 90;
        if (previousDark !== undefined && previousDark !== dark) flips += 1;
        previousDark = dark;
      }
      peak = Math.max(peak, flips / image.width);
    }
  }
  return peak;
}

export const WATERMARK_DETECTOR_VERSION = "v2" as const;

export interface WatermarkCornerEvidence {
  name: "tl" | "tr" | "bl" | "br";
  mean: number;
  stdev: number;
  darkFrac: number;
  brightFrac: number;
  flipRate: number;
  flagged: boolean;
  reason: string;
}

export interface WatermarkAnalysis {
  detectorVersion: typeof WATERMARK_DETECTOR_VERSION;
  flagged: boolean;
  corners: WatermarkCornerEvidence[];
}

function measureCornerPatch(image: DecodedImage, x0: number, y0: number, size: number, name: WatermarkCornerEvidence["name"]): WatermarkCornerEvidence {
  const values: number[] = [];
  let dark = 0;
  let bright = 0;
  let flipPeak = 0;
  for (let y = y0; y < y0 + size; y++) {
    let flips = 0;
    let previousDark: boolean | undefined;
    for (let x = x0; x < x0 + size; x++) {
      const yLum = lum(image.rgb, (y * image.width + x) * 3);
      values.push(yLum);
      if (yLum < 35) dark += 1;
      if (yLum > 215) bright += 1;
      const isDark = yLum < 90;
      if (previousDark !== undefined && previousDark !== isDark) flips += 1;
      previousDark = isDark;
    }
    flipPeak = Math.max(flipPeak, flips / size);
  }
  const n = Math.max(1, values.length);
  const mean = values.reduce((sum, value) => sum + value, 0) / n;
  const stdev = Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / n);
  const darkFrac = dark / n;
  const brightFrac = bright / n;
  const legacy = stdev > 28 && mean < 150;
  const bimodal = darkFrac >= 0.03 && brightFrac >= 0.03;
  const hairShadow = darkFrac >= 0.12 && brightFrac < 0.01;
  const midToneTexture = legacy && darkFrac < 0.05 && brightFrac < 0.02;
  const edgeLogo = flipPeak > 0.12 && bimodal;
  const microLogo = flipPeak > 0.1 && darkFrac >= 0.005 && brightFrac >= 0.005;
  const strongEdgeLogo = flipPeak > 0.35 && darkFrac >= 0.01 && brightFrac >= 0.01;
  let flagged = false;
  let reason = "clean";
  if (bimodal && legacy) {
    flagged = true;
    reason = "bimodal_corner_logo";
  } else if (edgeLogo || microLogo || strongEdgeLogo) {
    flagged = true;
    reason = "corner_edge_alternation";
  } else if (legacy && !hairShadow && !midToneTexture) {
    flagged = true;
    reason = "legacy_high_variance";
  } else if (hairShadow) {
    reason = "excluded_hair_shadow";
  } else if (midToneTexture) {
    reason = "excluded_mid_tone_texture";
  }
  return { name, mean, stdev, darkFrac, brightFrac, flipRate: flipPeak, flagged, reason };
}

/** Corner luminance watermark heuristic (v2: excludes hair-edge false positives, keeps logo-like corners). */
export function analyzeCornerWatermark(image: DecodedImage): WatermarkAnalysis {
  const size = Math.max(8, Math.floor(Math.min(image.width, image.height) * 0.08));
  const corners: WatermarkCornerEvidence[] = [
    measureCornerPatch(image, 0, 0, size, "tl"),
    measureCornerPatch(image, image.width - size, 0, size, "tr"),
    measureCornerPatch(image, 0, image.height - size, size, "bl"),
    measureCornerPatch(image, image.width - size, image.height - size, size, "br"),
  ];
  return {
    detectorVersion: WATERMARK_DETECTOR_VERSION,
    flagged: corners.some((corner) => corner.flagged),
    corners,
  };
}

export function cornerWatermark(image: DecodedImage): boolean {
  return analyzeCornerWatermark(image).flagged;
}

/** v1 behaviour retained for regression comparisons only. */
export function cornerWatermarkV1(image: DecodedImage): boolean {
  const size = Math.max(8, Math.floor(Math.min(image.width, image.height) * 0.08));
  const corners = [
    [0, 0],
    [image.width - size, 0],
    [0, image.height - size],
    [image.width - size, image.height - size],
  ];
  for (const [x0, y0] of corners) {
    const values: number[] = [];
    for (let y = y0!; y < y0! + size; y++) {
      for (let x = x0!; x < x0! + size; x++) values.push(lum(image.rgb, (y * image.width + x) * 3));
    }
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
    if (Math.sqrt(variance) > 28 && mean < 150) return true;
  }
  return false;
}

export function faceCrop(image: DecodedImage, label: string): FaceCrop | undefined {
  let minX = image.width;
  let minY = image.height;
  let maxX = 0;
  let maxY = 0;
  let n = 0;
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      if (!skin(image.rgb, (y * image.width + x) * 3)) continue;
      n += 1;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  if (n < 20 || maxX <= minX || maxY <= minY) return undefined;
  const padX = Math.floor((maxX - minX) * 0.15);
  const padY = Math.floor((maxY - minY) * 0.2);
  const x = Math.max(0, minX - padX);
  const y = Math.max(0, minY - padY);
  const width = Math.min(image.width - x, maxX - minX + padX * 2);
  const height = Math.min(image.height - y, maxY - minY + padY * 2);
  const bytes = encodeRgbPng(width, height, (px, py) => {
    const index = ((y + py) * image.width + (x + px)) * 3;
    return [image.rgb[index] ?? 0, image.rgb[index + 1] ?? 0, image.rgb[index + 2] ?? 0];
  });
  return { label, bounds: { x, y, width, height }, bytes };
}

export function decodePortrait(bytes: Buffer): DecodedImage | undefined {
  try {
    return decodePng(bytes);
  } catch {
    return undefined;
  }
}

export function referenceColour(bytes: Buffer): ReturnType<typeof colourStats> | undefined {
  const image = decodePortrait(bytes);
  return image ? colourStats(image) : undefined;
}
