import { colourDistance } from "./pixels.ts";
import { expectedRatio, type MeasuredImage } from "./review.ts";

export interface TechnicalCheck {
  item: string;
  measured: string | number | null;
  expected: string;
  result: "pass" | "fail" | "not_visible" | "unavailable";
  evidence: string;
  limitation?: string;
}

/** CPU-only measurements. These do not judge identity, costume, age, expression, or facial marks. */
export function technicalChecks(input: {
  measured: MeasuredImage;
  aspectRatio: string;
  sceneMean?: { r: number; g: number; b: number } | null;
}): TechnicalCheck[] {
  const measured = input.measured;
  const readable = check(
    "image_readable",
    measured.readable ? `${measured.width}x${measured.height} ${measured.mimeType}` : measured.decodeNote ?? "unreadable",
    "A complete PNG or JPEG.",
    measured.readable ? "pass" : "fail",
    measured.readable ? `Decoded ${measured.width}x${measured.height} ${measured.mimeType}, ${measured.byteLength} bytes.` : measured.decodeNote ?? "The file could not be decoded.",
  );
  const dimensions = !measured.readable || !measured.width || !measured.height
    ? check("aspect_ratio", null, `Within 8 percent of ${input.aspectRatio}.`, "unavailable", "Dimensions were not read.", "The image did not decode.")
    : check(
        "aspect_ratio",
        Number((measured.width / measured.height).toFixed(4)),
        `Within 8 percent of ${input.aspectRatio}.`,
        expectedRatio(measured.width, measured.height, input.aspectRatio) ? "pass" : "fail",
        `${measured.width}x${measured.height} against ${input.aspectRatio}.`,
      );
  const blank = measured.colour
    ? check(
        "not_blank",
        Number(measured.colour.luminanceStdDev.toFixed(3)),
        "Luminance standard deviation of at least 2.",
        measured.blank ? "fail" : "pass",
        measured.blank ? "The frame is near-uniform." : `Luminance standard deviation is ${measured.colour.luminanceStdDev.toFixed(2)}.`,
      )
    : check("not_blank", null, "Luminance standard deviation of at least 2.", "unavailable", "Colour statistics were not decoded.", measured.decodeNote);
  const text = measured.colour
    ? check(
        "no_unwanted_text",
        measured.textLike ? "margin contrast" : "none",
        "No high-contrast margin band.",
        measured.textLike ? "fail" : "pass",
        measured.textLike ? "A high-contrast band was measured in the margin." : "No margin text band was measured.",
      )
    : check("no_unwanted_text", null, "No high-contrast margin band.", "unavailable", "Margin text was not measured.", "This build measures margin text on decoded PNG pixels only.");
  const watermark = measured.colour
    ? check(
        "no_watermark",
        measured.watermark ? "corner contrast" : "none",
        "No high-contrast corner mark.",
        measured.watermark ? "fail" : "pass",
        measured.watermark ? "A high-contrast mark was measured in a corner." : "The corners match the surrounding background.",
      )
    : check("no_watermark", null, "No high-contrast corner mark.", "unavailable", "Corner marks were not measured.", "This build measures corners on decoded PNG pixels only.");
  const colour = !input.sceneMean
    ? check(
        "colour_match",
        measured.colour?.lab ? `Lab ${measured.colour.lab.L.toFixed(0)},${measured.colour.lab.a.toFixed(0)},${measured.colour.lab.b.toFixed(0)} ${measured.colour.colourTemperature}` : null,
        "Within 40 RGB units of an approved scene key.",
        "unavailable",
        measured.colour?.lab
          ? `Lab ${measured.colour.lab.L.toFixed(0)},${measured.colour.lab.a.toFixed(0)},${measured.colour.lab.b.toFixed(0)}, ${measured.colour.colourTemperature}. No scene key, so colour compliance is not claimed.`
          : "No approved scene-key colour was supplied.",
        "Colour comparison needs an approved scene key.",
      )
    : !measured.colour
      ? check("colour_match", null, "Within 40 RGB units of an approved scene key.", "unavailable", "Frame colour was not decoded.", measured.decodeNote)
      : (() => {
          const distance = colourDistance(
            { r: measured.colour!.meanR, g: measured.colour!.meanG, b: measured.colour!.meanB },
            input.sceneMean!,
          );
          const lab = measured.colour?.lab;
          const labText = lab ? ` Lab ${lab.L.toFixed(0)},${lab.a.toFixed(0)},${lab.b.toFixed(0)} ${measured.colour?.colourTemperature ?? "mixed"}.` : "";
          return check(
            "colour_match",
            Number(distance.toFixed(2)),
            "Within 40 RGB units of the approved scene key.",
            distance <= 40 ? "pass" : "fail",
            `Mean colour is ${distance.toFixed(1)} RGB units from the scene key.${labText}`,
          );
        })();
  const format = check(
    "format",
    measured.mimeType,
    "image/png or image/jpeg.",
    measured.mimeType === "image/png" || measured.mimeType === "image/jpeg" ? "pass" : "fail",
    `Declared type is ${measured.mimeType}.`,
    measured.mimeType === "image/jpeg" ? "JPEG pixels are not decoded, so colour, text, and watermark stay unavailable." : undefined,
  );
  return [readable, dimensions, blank, text, watermark, colour, format];
}

function check(
  item: string,
  measured: string | number | null,
  expected: string,
  result: TechnicalCheck["result"],
  evidence: string,
  limitation?: string,
): TechnicalCheck {
  return { item, measured, expected, result, evidence, limitation };
}
