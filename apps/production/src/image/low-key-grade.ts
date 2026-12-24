/**
 * Low-key grade: a deterministic colourist pass for scenes written as lit only by one small source ("almost black,
 * lit only by the red flame"). Nano Banana does not leave a person in near-black: fresh draws and relight edits both
 * keep a fill light on faces (The Last Signal SH003_01: 7 attempts, the composition right, only the light wrong).
 * A film does this in the grade, not in a reshoot; so does the storyboard.
 *
 * The source is found in the picture (the brightest saturated region, e.g. a red flame), everything is darkened by
 * its distance from it, and what the source still reaches takes the source's colour. Nothing is drawn: no pixel is
 * added, only darkened or tinted. The graded picture goes through the same QC as any other.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Scene light that only a single small practical lights: the cases the grade is for. */
export function isLowKeyLight(light: string): boolean {
  return /almost black|near[- ]?black|pitch[- ]?black|(?:in|into) darkness|leaving darkness|only (?:the|a|its) [a-z' ]*(?:flame|candle|match|torch|lantern|ember|glow)/i.test(light);
}

type Rgb = { r: number; g: number; b: number };

/**
 * ImageMagick 7 is `magick` (on Windows the only safe name: `convert.exe` is a Windows disk tool); ImageMagick 6
 * on Linux is `convert` / `identify`.
 */
let magickBinary: "magick" | "legacy" | undefined;
function imagemagick(tool: "convert" | "identify", args: string[]): string {
  if (!magickBinary) {
    try {
      execFileSync("magick", ["-version"], { stdio: "ignore" });
      magickBinary = "magick";
    } catch {
      if (process.platform === "win32") throw new Error("ImageMagick 7 (magick.exe) is required for the low-key grade; install it and put it on PATH.");
      magickBinary = "legacy";
    }
  }
  const [bin, full] = magickBinary === "magick" ? ["magick", tool === "identify" ? ["identify", ...args] : args] : [tool, args];
  return execFileSync(bin, full, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

function magick(args: string[]): string {
  return imagemagick("convert", args);
}

/** Where the light source is (full-size pixel coordinates) and its colour, 0..1 per channel. */
export function findLightSource(png: Buffer): { x: number; y: number; colour: Rgb; width: number; height: number } {
  const dir = mkdtempSync(join(tmpdir(), "lowkey-"));
  try {
    const input = join(dir, "in.png");
    writeFileSync(input, png);
    const [width, height] = magick([input, "-format", "%w %h", "info:"]).trim().split(" ").map(Number) as [number, number];
    // Saturation x brightness, at quarter size, blurred: a small bright coloured source wins over a lit white wall.
    const map = join(dir, "map.png");
    magick([input, "-resize", "25%", "-fx", "(max(r,max(g,b))-min(r,min(g,b)))*max(r,max(g,b))", "-colorspace", "gray", "-blur", "0x3", map]);
    const located = imagemagick("identify", ["-define", "identify:locate=maximum", "-define", "identify:limit=1", map]);
    const [, qx, qy] = /(\d+),(\d+)\s*$/m.exec(located.trim()) ?? [];
    const x = Math.round(Number(qx ?? 0) * 4);
    const y = Math.round(Number(qy ?? 0) * 4);
    // The source colour: the mean of a small patch around it, normalised to its brightest channel.
    const patch = magick([input, "-crop", `24x24+${Math.max(0, x - 12)}+${Math.max(0, y - 12)}`, "+repage", "-scale", "1x1!", "-format", "%[fx:r] %[fx:g] %[fx:b]", "info:"]).trim().split(" ").map(Number) as [number, number, number];
    const peak = Math.max(...patch, 1e-6);
    return { x, y, width, height, colour: { r: patch[0] / peak, g: patch[1] / peak, b: patch[2] / peak } };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Grade the picture: light falls off from the source (Gaussian, `reach` x the picture width), the dark floor keeps
 * shapes faintly readable, and lit areas take the source's colour.
 */
export function lowKeyGrade(png: Buffer, options: { reach?: number; floor?: number } = {}): { bytes: Buffer; source: ReturnType<typeof findLightSource> } {
  const source = findLightSource(png);
  const reach = options.reach ?? 0.45;
  const floor = options.floor ?? 0.1;
  const dir = mkdtempSync(join(tmpdir(), "lowkey-"));
  try {
    const input = join(dir, "in.png");
    const output = join(dir, "out.png");
    writeFileSync(input, png);
    const glow = `exp(-pow(hypot(i-${source.x},j-${source.y})/w/${reach},2))`;
    const channel = (c: number, mask: string) => `(u.${mask}*(${floor * (0.6 + 0.6 * c)}+${(0.95 * c).toFixed(3)}*gl))*(channel(${mask === "r" ? 1 : 0},${mask === "g" ? 1 : 0},${mask === "b" ? 1 : 0},0))`;
    const fx = `gl=${glow}; ${channel(source.colour.r, "r")} + ${channel(source.colour.g, "g")} + ${channel(source.colour.b, "b")}`;
    magick([input, "-fx", fx, output]);
    return { bytes: readFileSync(output), source };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
