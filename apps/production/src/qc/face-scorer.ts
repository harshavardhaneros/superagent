import { createHash } from "node:crypto";

/** Adapted from v2multi production/apps/production/src/qc/face.ts — still-image inputs. */

export interface FaceScoreInput {
  targetSha256: string;
  targetAssetId: string;
  referenceAssetIds: string[];
  referenceSha256s: string[];
  entityCodes: string[];
  deliverableType: string;
}

export interface FaceScoreResult {
  scorerId: string;
  configured: boolean;
  score: number | null;
  referenceAssetId?: string;
  referenceSha256?: string;
  threshold: number | null;
  evidence: string;
}

export interface FaceScorer {
  readonly id: string;
  readonly configured: boolean;
  score(input: FaceScoreInput): Promise<FaceScoreResult>;
}

export class UnconfiguredFaceScorer implements FaceScorer {
  readonly id = "none";
  readonly configured = false;

  async score(input: FaceScoreInput): Promise<FaceScoreResult> {
    return {
      scorerId: this.id,
      configured: false,
      score: null,
      threshold: null,
      evidence: `FaceScorer is not configured for ${input.targetAssetId}; no similarity score was recorded.`,
    };
  }
}

/** Tests and mock pipelines only — deterministic hash, not visual inspection. */
export class MockFaceScorer implements FaceScorer {
  readonly id = "mock";
  readonly configured = true;

  async score(input: FaceScoreInput): Promise<FaceScoreResult> {
    const h = createHash("sha256");
    for (const part of [input.targetSha256, ...input.referenceSha256s, ...input.entityCodes]) h.update(part).update("\0");
    const score = 0.7 + (h.digest().readUInt32BE(0) % 3000) / 10_000;
    return {
      scorerId: this.id,
      configured: true,
      score,
      referenceAssetId: input.referenceAssetIds[0],
      referenceSha256: input.referenceSha256s[0],
      threshold: 0.85,
      evidence: `MockFaceScorer deterministic score ${score.toFixed(4)} (not a real face embedding).`,
    };
  }
}

const FACE_DELIVERABLES = new Set([
  "character_design",
  "character_reference_sheet",
  "expression_set",
]);

export function faceComparisonApplicable(deliverableType: string, referenceAssetIds: string[]): boolean {
  return FACE_DELIVERABLES.has(deliverableType) && referenceAssetIds.length > 0;
}

export function faceScorerFor(options: { mockAllowed: boolean }): FaceScorer {
  return options.mockAllowed ? new MockFaceScorer() : new UnconfiguredFaceScorer();
}