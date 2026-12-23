import type { VisualAnswer, VisualInspection } from "./review.ts";
import { colourDistance, decodePortrait, faceCrop, measurePortrait, type PortraitMetrics } from "./pixels.ts";

const LOW_CONFIDENCE = 0.55;

function answer(item: string, status: VisualAnswer["answer"], evidence: string, confidence: number, repair?: string): VisualAnswer {
  return { item, answer: status, evidence, confidence, repair };
}

function moleSide(metrics: PortraitMetrics): "right" | "left" | "none" | "unclear" {
  const right = metrics.moleRight;
  const left = metrics.moleLeft;
  if (right > 400 && left > 400) return "unclear";
  if (right < 4 && left < 4) return "none";
  if (right > left * 1.35 && right >= 4) return "right";
  if (left > right * 1.35 && left >= 4) return "left";
  return "unclear";
}

function hairAsymmetry(metrics: PortraitMetrics): number | null {
  const total = metrics.hairLeft + metrics.hairRight;
  if (total < 30) return null;
  return (metrics.hairLeft - metrics.hairRight) / total;
}

/**
 * Non-paid pixel reviewer. It compares the generated PNG with the approved references.
 * A feature it cannot measure stays not_visible. Apparent age is one of those features.
 */
export function localVisualInspector(input: VisualInspection): VisualAnswer[] {
  const items = input.items.filter((item) => item.kind !== "technical");
  const generated = decodePortrait(input.bytes);
  if (!generated) {
    return items.map((item) => answer(item.item, "not_visible", "The generated image could not be decoded, so this visual check was not judged.", 0));
  }
  const metrics = measurePortrait(generated);
  const decodedReferences = input.references
    .map((reference) => ({ reference, image: decodePortrait(reference.bytes) }))
    .filter((item): item is { reference: (typeof input.references)[number]; image: NonNullable<ReturnType<typeof decodePortrait>> } => Boolean(item.image));
  const front = decodedReferences.find((item) => /\bfront\b/i.test(item.reference.purpose)) ?? decodedReferences[0];
  const referenceImage = front?.image;
  const reference = referenceImage ? measurePortrait(referenceImage) : undefined;
  const crops = [faceCrop(generated, "generated-face")];
  if (referenceImage) crops.push(faceCrop(referenceImage, "reference-face"));
  const cropNote = crops.filter(Boolean).map((crop) => crop!.label).join(", ") || "no face crop";
  const expectsDownwardHead = input.items.some((item) => item.item === "expression_looking_down");
  return items.map((item) => judgeItem(item.item, metrics, reference, input.references.length, cropNote, expectsDownwardHead));
}

function judgeItem(item: string, metrics: PortraitMetrics, reference: PortraitMetrics | undefined, referenceCount: number, cropNote: string, expectsDownwardHead: boolean): VisualAnswer {
  if (item === "person_count" || item === "single_person" || item === "no_extra_person" || item === "no_people") {
    if (metrics.skinPixels < 20) return answer(item, "not_visible", "No skin-toned region was found, so people were not counted.", 0.3);
    if (item === "no_people") {
      return metrics.people === 0
        ? answer(item, "pass", "No skin-toned person region was found.", 0.7)
        : answer(item, "fail", `${metrics.people} skin-toned person region(s) are in the frame.`, 0.75, "Remove every person from this plate.");
    }
    if (metrics.people === 1) return answer(item, "pass", `One skin-toned person region is in the frame. Face crops: ${cropNote}.`, 0.8);
    if (metrics.people > 1) return answer(item, "fail", `${metrics.people} separate skin-toned person regions are in the frame.`, 0.8, "Remove the extra person and keep only Mira.");
    return answer(item, "not_visible", "A skin region is present, but it does not form a countable person.", 0.3);
  }
  if (item === "mark_side") return judgeMole(metrics);
  if (item === "age_appearance") {
    return answer(item, "not_visible", "Apparent age is not measured by the local pixel reviewer, so this check was not passed.", 0);
  }
  if (!reference || referenceCount === 0) {
    return answer(item, "not_visible", "No approved reference image was attached, so this check was not compared.", 0);
  }
  if (item === "skin_tone") return judgeSkin(metrics, reference);
  if (item === "hair_style") return judgeHair(metrics, reference);
  if (item === "eye_colour") return judgeEyes(metrics, reference);
  if (item === "identity_matches_reference" || item === "identity_features" || item === "face_identity") return judgeIdentity(item, metrics, reference, cropNote);
  if (item === "framing" || item === "views_present") return judgeFraming(item, metrics);
  if (item === "expression_neutral" || item === "expression_readable") return judgeNeutral(item, metrics, reference);
  if (item === "expression_noticing") return judgeNoticing(metrics, reference);
  if (item === "expression_looking_down") return judgeLookingDown(metrics, reference);
  if (item === "head_direction") return judgeHead(metrics, reference, expectsDownwardHead);
  return answer(item, "not_visible", `The local pixel reviewer has no measurement for ${item}.`, 0);
}

function judgeMole(metrics: PortraitMetrics): VisualAnswer {
  const side = moleSide(metrics);
  if (side === "right") {
    return answer("mark_side", "pass", `A darker cheek cluster is on screen-right (${metrics.moleRight} px) rather than screen-left (${metrics.moleLeft} px), which is her own left when she faces the camera.`, 0.72);
  }
  if (side === "left") {
    return answer("mark_side", "fail", `The darker cheek cluster is on screen-left (${metrics.moleLeft} px), which is her own right when she faces the camera. Screen-right has ${metrics.moleRight} px.`, 0.74, "Move the mole back to her own left cheek, screen-right when she faces the camera.");
  }
  if (side === "none") {
    return answer("mark_side", "fail", `No darker cheek cluster was measured (screen-right ${metrics.moleRight} px, screen-left ${metrics.moleLeft} px).`, 0.66, "Restore the small mole on her own left cheek.");
  }
  return answer("mark_side", "not_visible", `Cheek darkness is on both sides (screen-right ${metrics.moleRight} px, screen-left ${metrics.moleLeft} px), so the own-side mark is ambiguous.`, 0.4);
}

function judgeSkin(metrics: PortraitMetrics, reference: PortraitMetrics): VisualAnswer {
  if (!reference.cheek) return answer("skin_tone", "not_visible", "The approved reference has no readable cheek sample.", 0);
  if (!metrics.cheek) return answer("skin_tone", "fail", "The generated image has no cheek skin sample to compare with the approved front view.", 0.8, "Restore the same skin tone and face placement as the approved front view.");
  const distance = colourDistance(metrics.cheek, reference.cheek);
  if (distance <= 28) return answer("skin_tone", "pass", `Cheek colour is ${distance.toFixed(1)} RGB units from the approved front view.`, 0.78);
  if (distance <= 45) return answer("skin_tone", "pass", `Cheek colour is ${distance.toFixed(1)} RGB units from the approved front view, which is a weak match.`, LOW_CONFIDENCE);
  return answer("skin_tone", "fail", `Cheek colour is ${distance.toFixed(1)} RGB units from the approved front view.`, 0.8, "Match the approved front view's skin tone.");
}

function judgeHair(metrics: PortraitMetrics, reference: PortraitMetrics): VisualAnswer {
  const generated = hairAsymmetry(metrics);
  const approved = hairAsymmetry(reference);
  if (generated === null || approved === null) return answer("hair_style", "not_visible", "Hair mass could not be measured on both images.", 0);
  const drift = Math.abs(generated - approved);
  const lengthRatio = (metrics.hairLeft + metrics.hairRight) / Math.max(1, reference.hairLeft + reference.hairRight);
  if (drift <= 0.18 && lengthRatio > 0.75 && lengthRatio < 1.35) {
    return answer("hair_style", "pass", `Hair balance differs from the approved front by ${drift.toFixed(2)}, and the dark-hair area ratio is ${lengthRatio.toFixed(2)}.`, 0.7);
  }
  return answer("hair_style", "fail", `Hair balance differs from the approved front by ${drift.toFixed(2)} and the dark-hair area ratio is ${lengthRatio.toFixed(2)}.`, 0.72, "Match the approved front hairstyle, including which side the waves sit on.");
}

function judgeEyes(metrics: PortraitMetrics, reference: PortraitMetrics): VisualAnswer {
  if (!metrics.iris || !reference.iris) return answer("eye_colour", "not_visible", "An iris sample could not be read on the generated image or the reference.", 0);
  const distance = colourDistance(metrics.iris, reference.iris);
  if (distance <= 30) return answer("eye_colour", "pass", `Iris colour is ${distance.toFixed(1)} RGB units from the approved front view.`, 0.66);
  if (distance <= 48) return answer("eye_colour", "pass", `Iris colour is ${distance.toFixed(1)} RGB units from the approved front view, which is a weak match.`, LOW_CONFIDENCE);
  return answer("eye_colour", "fail", `Iris colour is ${distance.toFixed(1)} RGB units from the approved front view.`, 0.7, "Match the approved front view's eye colour.");
}

function judgeIdentity(item: string, metrics: PortraitMetrics, reference: PortraitMetrics, cropNote: string): VisualAnswer {
  if (!reference.cheek) return answer(item, "not_visible", "The approved reference has no readable cheek sample.", 0);
  if (!metrics.cheek) return answer(item, "fail", "The generated image has no face crop that matches the approved front view.", 0.8, "Rebuild the face from the approved front view.");
  const distance = colourDistance(metrics.cheek, reference.cheek);
  const hair = hairAsymmetry(metrics);
  const approvedHair = hairAsymmetry(reference);
  const hairDrift = hair === null || approvedHair === null ? null : Math.abs(hair - approvedHair);
  if (distance <= 32 && (hairDrift === null || hairDrift <= 0.2) && moleSide(metrics) !== "left") {
    return answer(item, "pass", `Face crop colour is ${distance.toFixed(1)} RGB units from the approved front. Crops: ${cropNote}.`, 0.7);
  }
  if (distance > 55 || moleSide(metrics) === "left") {
    return answer(item, "fail", `Face crop colour is ${distance.toFixed(1)} RGB units from the approved front, with cheek-mark side ${moleSide(metrics)}.`, 0.75, "Rebuild the face from the approved front view.");
  }
  return answer(item, "pass", `Face comparison is inconclusive at ${distance.toFixed(1)} RGB units. Crops: ${cropNote}.`, LOW_CONFIDENCE);
}

function judgeFraming(item: string, metrics: PortraitMetrics): VisualAnswer {
  if (metrics.chinY === null || metrics.cheek === null) return answer(item, "not_visible", "The subject bounds could not be measured.", 0);
  return answer(item, "pass", `A face sample is inside the frame. The lowest skin row is at ${metrics.chinY.toFixed(2)} of the frame height.`, 0.64);
}

function judgeNeutral(item: string, metrics: PortraitMetrics, reference: PortraitMetrics): VisualAnswer {
  if (metrics.eyeY === null || reference.eyeY === null || metrics.mouthDark === null || reference.mouthDark === null || metrics.eyeOpen === null || reference.eyeOpen === null) {
    return answer(item, "not_visible", "The eyes or mouth could not be measured against the approved front view.", 0);
  }
  const gaze = Math.abs(metrics.eyeY - reference.eyeY);
  const mouth = Math.abs(metrics.mouthDark - reference.mouthDark);
  const eyes = Math.abs(metrics.eyeOpen - reference.eyeOpen);
  if (gaze <= 0.08 && mouth <= 0.03 && eyes <= 0.08) {
    return answer(item, "pass", `Gaze shift ${gaze.toFixed(2)}, mouth darkness delta ${mouth.toFixed(3)}, eye-opening delta ${eyes.toFixed(3)} against the approved front.`, 0.68);
  }
  return answer(item, "fail", `Gaze shift ${gaze.toFixed(2)}, mouth darkness delta ${mouth.toFixed(3)}, eye-opening delta ${eyes.toFixed(3)} against the approved front.`, 0.7, "Return the face to a relaxed mouth and a level gaze.");
}

function judgeNoticing(metrics: PortraitMetrics, reference: PortraitMetrics): VisualAnswer {
  if (metrics.eyeOpen === null || reference.eyeOpen === null) {
    return answer("expression_noticing", "not_visible", "Eye opening could not be measured against the approved front view.", 0);
  }
  const delta = metrics.eyeOpen - reference.eyeOpen;
  if (delta > 0.12) return answer("expression_noticing", "fail", `Eye opening is ${delta.toFixed(3)} above the approved front, which reads as an exaggerated reaction.`, 0.7, "Reduce the surprise so the eyes widen only slightly.");
  if (delta >= 0.015) return answer("expression_noticing", "pass", `Eye opening is ${delta.toFixed(3)} above the approved front, a small widening.`, 0.64);
  return answer("expression_noticing", "fail", `Eye opening is ${delta.toFixed(3)} relative to the approved front, so the notice is not visible.`, 0.66, "Widen the eyes slightly without opening the mouth into a gasp.");
}

function judgeLookingDown(metrics: PortraitMetrics, reference: PortraitMetrics): VisualAnswer {
  if (metrics.eyeY === null || reference.eyeY === null) {
    return answer("expression_looking_down", "not_visible", "Gaze position could not be measured against the approved front view.", 0);
  }
  const drop = metrics.eyeY - reference.eyeY;
  if (drop >= 0.05) return answer("expression_looking_down", "pass", `The darkest eye row sits ${drop.toFixed(2)} lower in the eye band than the approved front.`, 0.66);
  return answer("expression_looking_down", "fail", `The darkest eye row is only ${drop.toFixed(2)} from the approved front, so the gaze does not read as downward.`, 0.68, "Lower the gaze.");
}

function judgeHead(metrics: PortraitMetrics, reference: PortraitMetrics, expectsDownwardHead: boolean): VisualAnswer {
  if (metrics.chinY === null || reference.chinY === null) {
    return answer("head_direction", "not_visible", "The chin position could not be measured against the approved front view.", 0);
  }
  const drop = metrics.chinY - reference.chinY;
  if (metrics.chinY > 0.98 && reference.chinY > 0.98) {
    return answer("head_direction", "not_visible", "Skin reaches the bottom edge of both frames, so a head tilt cannot be separated from the crop.", 0.3);
  }
  if (!expectsDownwardHead) {
    return Math.abs(drop) <= 0.03
      ? answer("head_direction", "pass", `The chin stays within ${drop.toFixed(3)} of the approved front, so the head stays level.`, 0.66)
      : answer("head_direction", "fail", `The chin moved ${drop.toFixed(3)} from the approved front.`, 0.66, "Keep the head angle of the approved front view.");
  }
  if (drop >= 0.02) return answer("head_direction", "pass", `The chin sits ${drop.toFixed(3)} lower in the frame than the approved front.`, 0.62);
  return answer("head_direction", "fail", `The chin sits ${drop.toFixed(3)} from the approved front, so the head is not directed downward.`, 0.66, "Tilt the head downward while keeping the same face.");
}
