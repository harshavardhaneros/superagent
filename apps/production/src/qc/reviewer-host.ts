import { createHash } from "node:crypto";
import type { IndependentQcPacket } from "./independent.ts";
import { assertPromptAbsent } from "./packet.ts";
import { inspectClaudeAuth } from "./claude-code/auth.ts";
import { requestedOpusModel } from "./claude-code/opus-model.ts";

export interface ReviewerImageInput {
  role: "target" | "reference";
  label: string;
  assetId: string;
  mimeType: string;
  bytes: Buffer;
}

export interface ReviewerPayload {
  packet: IndependentQcPacket;
  images: ReviewerImageInput[];
}

export type ReviewerHostState =
  | { state: "claude_code_opus_ready"; runtime: "claude_code"; model: string; authenticationMethod: "api-key" | "login"; paid: true }
  | { state: "reviewer_unavailable"; runtime: null; model: null; paid: false; imagesWouldBeAttached: true; reason: string };

export type ReviewerHostStatus = ReviewerHostState & { gpu: false };

/** The packet plus the actual image bytes. Paths and ids are not a substitute for the bytes. */
export function buildReviewerPayload(input: { packet: IndependentQcPacket; images: ReviewerImageInput[]; forbiddenText?: string }): ReviewerPayload {
  if (!input.images.some((image) => image.role === "target" && image.bytes.length > 0)) {
    throw new Error("The reviewer payload has no target image bytes.");
  }
  const payload: ReviewerPayload = {
    packet: input.packet,
    images: input.images.map((image) => ({ ...image, bytes: image.bytes })),
  };
  assertPromptAbsent(payload, input.forbiddenText);
  assertPromptAbsent(serializeReviewerPayload(payload), input.forbiddenText);
  return payload;
}

export function serializeReviewerPayload(payload: ReviewerPayload): string {
  return JSON.stringify({
    packet: payload.packet,
    images: payload.images.map((image) => ({
      role: image.role,
      label: image.label,
      assetId: image.assetId,
      mimeType: image.mimeType,
      byteLength: image.bytes.length,
      sha256: createHash("sha256").update(image.bytes).digest("hex"),
    })),
  });
}

/** Whether Claude Code + Opus can run as the semantic reviewer (no secrets logged). */
export function reviewerHostStatus(env: NodeJS.ProcessEnv = process.env): ReviewerHostStatus {
  const allow = env.EROS_ALLOW_CLAUDE_CODE_QC === "1";
  const auth = inspectClaudeAuth(env);
  try {
    const model = requestedOpusModel(env);
    if (allow && auth.canStartChild) {
      return {
        state: "claude_code_opus_ready",
        runtime: "claude_code",
        model,
        authenticationMethod: auth.authMode,
        paid: true,
        gpu: false,
      };
    }
  } catch {
    // fall through
  }
  const reason = !allow
    ? "Claude Opus QC is disabled until EROS_ALLOW_CLAUDE_CODE_QC=1 and an authorized live run."
    : auth.blocker ?? "Claude Code is not configured.";
  return {
    state: "reviewer_unavailable",
    runtime: null,
    model: null,
    paid: false,
    gpu: false,
    imagesWouldBeAttached: true,
    reason,
  };
}