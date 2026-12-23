import { deflateSync, inflateSync } from "node:zlib";

export interface DecodedImage {
  width: number;
  height: number;
  channels: 3 | 4;
  rgb: Uint8Array;
}

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function crc32(buf: Buffer): number {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]!;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return ~c >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

/** Uncompressed-looking RGB PNG used by the mock provider and tests. */
export function encodeRgbPng(width: number, height: number, paint: (x: number, y: number) => [number, number, number]): Buffer {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (width * 3 + 1);
    raw[row] = 0;
    for (let x = 0; x < width; x++) {
      const [r, g, b] = paint(x, y);
      const i = row + 1 + x * 3;
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    PNG_SIGNATURE,
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

export function patternedPng(width = 64, height = 80, seed = 1): Buffer {
  return encodeRgbPng(width, height, (x, y) => {
    const cx = width * 0.5;
    const cy = height * 0.42;
    const dx = (x - cx) / (width * 0.22);
    const dy = (y - cy) / (height * 0.28);
    const inFace = dx * dx + dy * dy < 1;
    if (inFace) {
      const screenRightCheek = x > cx + width * 0.08 && y > cy && y < cy + height * 0.08;
      if (screenRightCheek) return [40, 28, 22];
      return [140 + (seed % 20), 96, 72];
    }
    const hair = y < cy && Math.abs(x - cx) < width * 0.26;
    if (hair) return [18, 16, 20];
    return [214, 214, 210];
  });
}

export function readPngSize(bytes: Buffer): { width: number; height: number } | undefined {
  if (bytes.length < 24 || !bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return undefined;
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

/** Fit inside maxPx (v2multi QC ref/key thumb policy) for MCP packet delivery. */
export function fitInsideReviewPng(bytes: Buffer, maxPx: number): { png: Buffer; width: number; height: number; originalWidth: number; originalHeight: number; thumbnailed: boolean } {
  const pngSize = readPngSize(bytes);
  const originalWidth = pngSize?.width ?? readJpegSize(bytes)?.width;
  const originalHeight = pngSize?.height ?? readJpegSize(bytes)?.height;
  if (!originalWidth || !originalHeight) throw new Error("Cannot size image for QC thumb.");
  if (!pngSize) {
    if (originalWidth <= maxPx && originalHeight <= maxPx) {
      return { png: bytes, width: originalWidth, height: originalHeight, originalWidth, originalHeight, thumbnailed: false };
    }
    throw new Error("QC MCP thumbs require PNG; JPEG larger than max must be converted offline.");
  }
  if (originalWidth <= maxPx && originalHeight <= maxPx) {
    return { png: bytes, width: originalWidth, height: originalHeight, originalWidth, originalHeight, thumbnailed: false };
  }
  const scale = maxPx / Math.max(originalWidth, originalHeight);
  const width = Math.max(1, Math.round(originalWidth * scale));
  const height = Math.max(1, Math.round(originalHeight * scale));
  const decoded = decodePng(bytes);
  const png = encodeRgbPng(width, height, (x, y) => {
    const sx = Math.min(decoded.width - 1, Math.floor((x / width) * decoded.width));
    const sy = Math.min(decoded.height - 1, Math.floor((y / height) * decoded.height));
    const i = (sy * decoded.width + sx) * 3;
    return [decoded.rgb[i]!, decoded.rgb[i + 1]!, decoded.rgb[i + 2]!];
  });
  return { png, width, height, originalWidth, originalHeight, thumbnailed: true };
}

export function readJpegSize(bytes: Buffer): { width: number; height: number } | undefined {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return undefined;
  let offset = 2;
  while (offset + 8 < bytes.length) {
    if (bytes[offset] !== 0xff) return undefined;
    const marker = bytes[offset + 1]!;
    const length = bytes.readUInt16BE(offset + 2);
    if (marker >= 0xc0 && marker <= 0xc3) {
      return { height: bytes.readUInt16BE(offset + 5), width: bytes.readUInt16BE(offset + 7) };
    }
    offset += 2 + length;
  }
  return undefined;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

export function decodePng(bytes: Buffer): DecodedImage {
  const size = readPngSize(bytes);
  if (!size) throw new Error("Not a PNG.");
  let offset = 8;
  const idat: Buffer[] = [];
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  while (offset + 8 <= bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.subarray(offset + 4, offset + 8).toString("ascii");
    const data = bytes.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      bitDepth = data[8]!;
      colorType = data[9]!;
      interlace = data[12]!;
    } else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    offset += 12 + length;
  }
  if (bitDepth !== 8 || interlace !== 0 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(`PNG pixel decode supports 8-bit non-interlaced RGB or RGBA. Got depth ${bitDepth} type ${colorType} interlace ${interlace}.`);
  }
  const channels = colorType === 6 ? 4 : 3;
  const inflated = inflateSync(Buffer.concat(idat));
  const stride = size.width * channels;
  const rgb = new Uint8Array(size.width * size.height * 3);
  let prev = Buffer.alloc(stride);
  let src = 0;
  for (let y = 0; y < size.height; y++) {
    const filter = inflated[src++]!;
    const row = Buffer.from(inflated.subarray(src, src + stride));
    src += stride;
    const recon = Buffer.alloc(stride);
    for (let i = 0; i < stride; i++) {
      const x = row[i]!;
      const a = i >= channels ? recon[i - channels]! : 0;
      const b = prev[i]!;
      const c = i >= channels ? prev[i - channels]! : 0;
      let value = x;
      if (filter === 1) value = (x + a) & 255;
      else if (filter === 2) value = (x + b) & 255;
      else if (filter === 3) value = (x + Math.floor((a + b) / 2)) & 255;
      else if (filter === 4) value = (x + paeth(a, b, c)) & 255;
      else if (filter !== 0) throw new Error(`Unknown PNG filter ${filter}.`);
      recon[i] = value;
    }
    for (let x = 0; x < size.width; x++) {
      const s = x * channels;
      const d = (y * size.width + x) * 3;
      rgb[d] = recon[s]!;
      rgb[d + 1] = recon[s + 1]!;
      rgb[d + 2] = recon[s + 2]!;
    }
    prev = recon;
  }
  return { width: size.width, height: size.height, channels, rgb };
}

/** Local review strip. This does not call an image provider. */
export function stitchHorizontal(images: DecodedImage[]): Buffer {
  const height = images[0]?.height ?? 0;
  if (!images.length || images.some((image) => image.height !== height)) throw new Error("Contact sheet images must share one height.");
  const gap = 8;
  const width = images.reduce((sum, image) => sum + image.width, 0) + gap * (images.length - 1);
  return encodeRgbPng(width, height, (x, y) => {
    let cursor = 0;
    for (const image of images) {
      if (x < cursor + image.width) {
        const local = x - cursor;
        const index = (y * image.width + local) * 3;
        return [image.rgb[index] ?? 0, image.rgb[index + 1] ?? 0, image.rgb[index + 2] ?? 0];
      }
      cursor += image.width;
      if (x < cursor + gap) return [230, 230, 228];
      cursor += gap;
    }
    return [230, 230, 228];
  });
}

export function colourStats(image: DecodedImage): { meanR: number; meanG: number; meanB: number; luminanceStdDev: number; lab: { L: number; a: number; b: number }; colourTemperature: "warm" | "cool" | "mixed" } {
  const n = image.width * image.height;
  let r = 0;
  let g = 0;
  let b = 0;
  let L = 0;
  let a = 0;
  let labB = 0;
  const lum: number[] = [];
  for (let i = 0; i < n; i++) {
    const rr = image.rgb[i * 3]!;
    const gg = image.rgb[i * 3 + 1]!;
    const bb = image.rgb[i * 3 + 2]!;
    r += rr;
    g += gg;
    b += bb;
    const lab = rgbToLab(rr, gg, bb);
    L += lab.L;
    a += lab.a;
    labB += lab.b;
    lum.push(0.2126 * rr + 0.7152 * gg + 0.0722 * bb);
  }
  const mean = lum.reduce((s, v) => s + v, 0) / n;
  const variance = lum.reduce((s, v) => s + (v - mean) ** 2, 0) / n;
  const meanR = r / n;
  const meanB = b / n;
  const colourTemperature = meanR > meanB + 15 ? "warm" : meanB > meanR + 15 ? "cool" : "mixed";
  return { meanR, meanG: g / n, meanB, luminanceStdDev: Math.sqrt(variance), lab: { L: L / n, a: a / n, b: labB / n }, colourTemperature };
}

function rgbToLab(rr: number, gg: number, bb: number): { L: number; a: number; b: number } {
  const linear = (channel: number) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const r = linear(rr);
  const g = linear(gg);
  const b = linear(bb);
  const x = (r * 0.4124564 + g * 0.3575761 + b * 0.1804375) / 0.95047;
  const y = r * 0.2126729 + g * 0.7151522 + b * 0.072175;
  const z = (r * 0.0193339 + g * 0.119192 + b * 0.9503041) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return { L: 116 * f(y) - 16, a: 500 * (f(x) - f(y)), b: 200 * (f(y) - f(z)) };
}
