import { decodePng, encodeRgbPng } from "../image/png.ts";
import { decodePortrait, faceCrop } from "./pixels.ts";
import type { ReviewerImageInput } from "./reviewer-host.ts";

export type ScreenLabel = "SCREEN-LEFT" | "SCREEN-RIGHT";

export function labelledFaceCropsFromTarget(bytes: Buffer): Array<{ label: ScreenLabel; bytes: Buffer }> {
  const decoded = decodePortrait(bytes);
  if (!decoded) return [];
  const face = faceCrop(decoded, "face");
  if (!face) return [];
  const crop = decodePng(face.bytes);
  const mid = Math.max(1, Math.floor(crop.width / 2));
  const leftWidth = mid;
  const rightWidth = crop.width - mid;
  const left = encodeRgbPng(leftWidth, crop.height, (x, y) => pixel(crop, x, y));
  const right = encodeRgbPng(rightWidth, crop.height, (x, y) => pixel(crop, x + mid, y));
  return [
    { label: "SCREEN-LEFT", bytes: left },
    { label: "SCREEN-RIGHT", bytes: right },
  ];
}

/** Full target image plus enlarged face halves for mark inspection. */
export function expandReviewerImages(images: ReviewerImageInput[]): ReviewerImageInput[] {
  const out: ReviewerImageInput[] = [];
  for (const image of images) {
    out.push(image);
    if (image.role !== "target" || image.bytes.length === 0) continue;
    for (const crop of labelledFaceCropsFromTarget(image.bytes)) {
      out.push({
        role: "reference",
        label: `${crop.label} face crop (eyebrow region)`,
        assetId: `${image.assetId}:${crop.label}`,
        mimeType: "image/png",
        bytes: crop.bytes,
      });
    }
  }
  return out;
}

function pixel(image: ReturnType<typeof decodePng>, x: number, y: number): [number, number, number] {
  const index = (y * image.width + x) * 3;
  return [image.rgb[index] ?? 0, image.rgb[index + 1] ?? 0, image.rgb[index + 2] ?? 0];
}