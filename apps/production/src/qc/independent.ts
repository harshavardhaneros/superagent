import { qcRulesFingerprint } from "./review-rules.ts";
import { createHash } from "node:crypto";
import type { QcVerdict } from "../schemas.ts";
import { assertPromptAbsent } from "./packet.ts";
import type { IndependentChecklistItem } from "./checklist-v2.ts";
import type { TechnicalCheck } from "./technical-v2.ts";
import { verdictFrom, type VisualAnswer } from "./review.ts";
import { VisionReviewError } from "./vision.ts";
import { markSideEvidenceAcceptable } from "./mark-evidence.ts";
import { validateSemanticEvidenceItem } from "./verdict-evidence.ts";
import { answerIsSemanticPlaceholder } from "./observation-state.ts";

/** Evidence length limits (v2multi rules/qc-verdict.ts EVIDENCE). */
export const QC_EVIDENCE_LIMITS = { min: 8, max: 400, explain: 40 } as const;

export interface IndependentAssetIdentity {
  assetId: string;
  deliverableType: string;
  width: number;
  height: number;
  mimeType: string;
  sha256: string;
  inputsHash: string;
  lineage: "current" | "stale";
  revision: number;
}

export interface IndependentQcPacket {
  level: "image_asset";
  targetId: string;
  packetId: string;
  reviewer: "qc-reviewer";
  sawGenerationPrompt: false;
  semanticAvailable: boolean;
  semanticStatus: "unavailable" | "available";
  asset: IndependentAssetIdentity;
  references: Array<{ assetId: string; role: string; sha256: string; deliverableType: string; view?: string }>;
  checklist: IndependentChecklistItem[];
  technical: TechnicalCheck[];
  images: Array<{ label: string; mimeType: string }>;
}

export interface IndependentVerdict {
  level: "image_asset";
  targetId: string;
  packetId: string;
  answers: Array<{ item: string; mustPass: boolean; answer: "pass" | "fail" | "not_visible"; confidence: number; evidence: string }>;
  verdict: QcVerdict;
  reviewer: "qc-reviewer";
}

/** Server-built packet. Approved references only. The generation prompt is not an input. */
export function buildIndependentPacket(input: {
  asset: IndependentAssetIdentity;
  references: Array<{ assetId: string; role: string; sha256: string; deliverableType: string; view?: string; approved: boolean; lineage: "current" | "stale" }>;
  checklist: IndependentChecklistItem[];
  technical: TechnicalCheck[];
  images: Array<{ label: string; mimeType: string }>;
  extra?: unknown;
}): IndependentQcPacket {
  assertPromptAbsent(input.extra);
  assertPromptAbsent(input.checklist);
  assertPromptAbsent(input.technical);
  const references = input.references
    .filter((reference) => reference.approved && reference.lineage === "current")
    .map((reference) => ({
      assetId: reference.assetId,
      role: reference.role,
      sha256: reference.sha256,
      deliverableType: reference.deliverableType,
      view: reference.view,
    }));
  const packet: IndependentQcPacket = {
    level: "image_asset",
    targetId: input.asset.assetId,
    packetId: "",
    reviewer: "qc-reviewer",
    sawGenerationPrompt: false,
    semanticAvailable: false,
    semanticStatus: "unavailable",
    asset: { ...input.asset },
    references,
    checklist: input.checklist.map((entry) => ({ ...entry, referenceAssetIds: [...entry.referenceAssetIds] })),
    technical: input.technical.map((entry) => ({ ...entry })),
    images: input.images.map((image) => ({ label: image.label, mimeType: image.mimeType })),
  };
  packet.packetId = packetFingerprint(packet);
  assertPromptAbsent(packet);
  return packet;
}

export function packetFingerprint(packet: Omit<IndependentQcPacket, "packetId"> & { packetId?: string }): string {
  const body = {
    assetId: packet.asset.assetId,
    sha256: packet.asset.sha256,
    inputsHash: packet.asset.inputsHash,
    revision: packet.asset.revision,
    lineage: packet.asset.lineage,
    references: packet.references.map((reference) => [reference.assetId, reference.sha256, reference.role]),
    checklist: packet.checklist.map((entry) => [entry.item, entry.description, entry.expected, entry.checkable, entry.mustPass]),
    // A rule-file or verdict-logic change is a different packet: its review gets its own append-only record.
    rules: qcRulesFingerprint(),
    technical: packet.technical.map((entry) => [entry.item, entry.result, entry.measured]),
  };
  return createHash("sha256").update(JSON.stringify(body)).digest("hex");
}

export function qcStillApplies(record: { sha256: string; inputsHash: string }, asset: { sha256: string; inputsHash: string; lineage: "current" | "stale" }): boolean {
  return asset.lineage === "current" && asset.sha256 === record.sha256 && asset.inputsHash === record.inputsHash;
}

/**
 * Validates a reviewer verdict against the packet the server built.
 * A semantic pass is refused while semantic inference is unavailable.
 * This does not write an approval.
 */
export function assetBytesUnchanged(
  packet: { sha256: string; inputsHash: string },
  current: { sha256: string; inputsHash: string },
): boolean {
  return packet.sha256 === current.sha256 && packet.inputsHash === current.inputsHash;
}

export function validateIndependentVerdict(input: {
  packet: IndependentQcPacket;
  verdict: IndependentVerdict;
  current: { sha256: string; inputsHash: string; lineage: "current" | "stale" };
  forbiddenText?: string;
  /** Append-only batch QC on superseded originals (persistAssetQc false). Does not make stale assets selectable. */
  allowStaleLineage?: boolean;
}): { verdict: QcVerdict; approvalWritten: false; semanticallySelectable: false } {
  assertPromptAbsent(input.verdict, input.forbiddenText);
  const { packet, verdict } = input;
  if (verdict.level !== "image_asset") throw new VisionReviewError("The verdict level must be image_asset.");
  if (verdict.reviewer !== "qc-reviewer") throw new VisionReviewError("The reviewer identity must be qc-reviewer.");
  if (verdict.targetId !== packet.targetId || verdict.targetId !== packet.asset.assetId) throw new VisionReviewError("The verdict target does not match the packet.");
  if (verdict.packetId !== packet.packetId) throw new VisionReviewError("The verdict names a stale or unknown packet.");
  if (!assetBytesUnchanged(packet.asset, input.current)) {
    throw new VisionReviewError("The asset changed after the packet was built.");
  }
  if (!input.allowStaleLineage && !qcStillApplies({ sha256: packet.asset.sha256, inputsHash: packet.asset.inputsHash }, input.current)) {
    throw new VisionReviewError("A stale asset cannot take a new selectable verdict.");
  }
  for (const answer of verdict.answers) {
    const spec = packet.checklist.find((entry) => entry.item === answer.item);
    const measured = packet.technical.find((entry) => entry.item === answer.item);
    if (measured?.result === "fail" && answer.answer === "pass") {
      throw new VisionReviewError(`${answer.item} is over its measured limit and cannot pass.`);
    }
    if (answerIsSemanticPlaceholder(answer.evidence)) continue;
    if (spec?.item === "mark_side" || spec?.item === "identifying_marks_own_side") {
      const markOk = markSideEvidenceAcceptable(answer.answer, answer.evidence);
      if (!markOk.ok) throw new VisionReviewError(`${spec.item}: ${markOk.reason}`);
    } else if (spec && sideItem(spec) && answer.answer !== "not_visible" && !sideReasoning(answer.evidence)) {
      throw new VisionReviewError(`${answer.item} needs the screen side and the character's own side in the evidence, or not_visible.`);
    }
  }
  const checkable = packet.checklist.filter((entry) => entry.checkable);
  const seen = new Map<string, number>();
  for (const answer of verdict.answers) {
    seen.set(answer.item, (seen.get(answer.item) ?? 0) + 1);
    if (!packet.checklist.some((entry) => entry.item === answer.item)) throw new VisionReviewError(`Unknown checklist item ${answer.item}.`);
    const spec = packet.checklist.find((entry) => entry.item === answer.item)!;
    if (!spec.checkable) throw new VisionReviewError(`${answer.item} is not checkable and cannot be answered.`);
    if (answer.answer !== "pass" && answer.answer !== "fail" && answer.answer !== "not_visible" && answer.answer !== "not_applicable") {
      throw new VisionReviewError(`Invalid result for ${answer.item}.`);
    }
    const evidenceLen = answer.evidence?.trim().length ?? 0;
    if (evidenceLen < QC_EVIDENCE_LIMITS.min || evidenceLen > QC_EVIDENCE_LIMITS.max) {
      throw new VisionReviewError(
        `The answer for ${answer.item} needs evidence between ${QC_EVIDENCE_LIMITS.min} and ${QC_EVIDENCE_LIMITS.max} characters (got ${evidenceLen}).`,
      );
    }
    const visualNotVisible = spec.kind !== "technical" && !["image_readable", "aspect_ratio", "not_blank", "no_unwanted_text", "no_watermark", "colour_match", "format"].includes(spec.item);
    if (!answerIsSemanticPlaceholder(answer.evidence)) {
      const evidenceProblem = validateSemanticEvidenceItem(answer.item, answer.answer, answer.evidence, visualNotVisible);
      if (evidenceProblem) throw new VisionReviewError(evidenceProblem);
    }
    if (answer.confidence < 0 || answer.confidence > 1 || Number.isNaN(answer.confidence)) throw new VisionReviewError(`The answer for ${answer.item} needs a confidence from 0 to 1.`);
    if (answer.mustPass !== spec.mustPass) throw new VisionReviewError(`The answer for ${answer.item} changed must_pass.`);
  }
  for (const [item, count] of seen) {
    if (count !== 1) throw new VisionReviewError(`The reviewer returned more than one answer for ${item}.`);
  }
  for (const entry of checkable) {
    if (!seen.has(entry.item)) throw new VisionReviewError(`The reviewer must return exactly one answer for ${entry.item}.`);
  }
  const mandatoryGap = packet.checklist.some((entry) => entry.mustPass && !entry.checkable);
  const answers: VisualAnswer[] = verdict.answers.map((answer) => ({ item: answer.item, answer: answer.answer, evidence: answer.evidence, confidence: answer.confidence }));
  const computed = verdictFrom(answers.map((answer) => ({ ...answer, mustPass: checkable.find((entry) => entry.item === answer.item)?.mustPass ?? true })));
  const expected = mandatoryGap && computed === "pass" ? "fail" : computed;
  if (verdict.verdict !== expected) throw new VisionReviewError(`The overall verdict contradicts the answers. Expected ${expected}.`);
  const semanticPass = verdict.answers.some((answer) => {
    const spec = packet.checklist.find((entry) => entry.item === answer.item);
    return spec && spec.kind !== "technical" && answer.answer === "pass";
  });
  if (!packet.semanticAvailable && (semanticPass || verdict.verdict === "pass")) {
    throw new VisionReviewError("Semantic inference has not run, so this verdict cannot pass.");
  }
  return { verdict: expected, approvalWritten: false, semanticallySelectable: false };
}

const SCREEN_SIDE = /\b(?:screen|frame|picture|image)[\s-]?(?:left|right)\b/i;
const OWN_SIDE = /\bown\s+(?:left|right)\b|\b(?:his|her|their)\s+(?:own\s+)?(?:left|right)\b/i;

function sideItem(item: IndependentChecklistItem): boolean {
  return item.item === "mark_side"
    || item.item === "identifying_marks_own_side"
    || item.item === "screen_side"
    || /\bown\s+(?:left|right)\b/i.test(`${item.expected} ${item.description}`);
}

function sideReasoning(evidence: string): boolean {
  return SCREEN_SIDE.test(evidence) && OWN_SIDE.test(evidence);
}

/** A recorded review is current only when it names the packet the server would build now. */
export function reviewIsCurrent(recordedPacketId: string, packetNow: IndependentQcPacket): boolean {
  return recordedPacketId === packetNow.packetId;
}

export function semanticallySelectable(input: { semanticAvailable: boolean; verdict: QcVerdict; lineage: "current" | "stale"; applies: boolean }): boolean {
  return input.semanticAvailable && input.verdict === "pass" && input.lineage === "current" && input.applies;
}
