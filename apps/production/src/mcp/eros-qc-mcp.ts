import { randomUUID } from "node:crypto";
import { reviewRulesForTask } from "../qc/review-rules.ts";
import { resolveTaskQcMetadata } from "../qc/task-qc-registry.ts";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ProjectFixture } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { getQcPacketForAsset, type QcPacketImageEvidence } from "../qc/get-qc-packet-for-asset.ts";
import { recordIndependentQcVerdict, QcVerdictRefusal } from "../qc/record-independent-verdict.ts";
import { recordQcMiss } from "../qc/miss.ts";
import { writeQcRepairs } from "../qc/fix-list.ts";
import type { SemanticReviewerMode } from "../qc/semantic-reviewer-config.ts";
import { fitInsideReviewPicture, maxPxForQcPicture, QC_PICTURES } from "../image/review-picture.ts";

/** Default max edge when role is unknown (tests). */
export const MCP_QC_PICTURE_MAX_PX = QC_PICTURES.refPx;

export const EROS_QC_MCP_SERVER_KEY = "eros_qc";
export const EROS_QC_MCP_TOOL_PREFIX = `mcp__${EROS_QC_MCP_SERVER_KEY}__`;
export const QC_ANSWERS_PER_CALL = 500;

const GetPacketInput = z.object({
  project_id: z.string().min(1),
  level: z.literal("image_asset"),
  target_id: z.string().min(1),
});

const GetPictureInput = z.object({
  project_id: z.string().min(1),
  level: z.literal("image_asset"),
  target_id: z.string().min(1),
  packet_id: z.string().min(8),
  picture_index: z.number().int().min(0),
});

const AnswerSchema = z.object({
  item: z.string().min(1),
  answer: z.enum(["pass", "fail", "not_visible"]),
  evidence: z.string().min(8),
  confidence: z.number().min(0).max(1),
  /** For a failed must-pass row: one imperative sentence telling the image model what the picture must show instead. */
  repair: z.string().min(8).max(400).optional(),
});

const RecordVerdictInput = z.object({
  level: z.literal("image_asset"),
  targetId: z.string().min(1),
  packetId: z.string().min(8),
  answers: z.array(AnswerSchema).min(1),
  reviewer: z.literal("qc-reviewer"),
});

const AddAnswersInput = z.object({
  project_id: z.string().min(1),
  level: z.literal("image_asset"),
  target_id: z.string().min(1),
  packet_id: z.string().min(8),
  answers: z.array(AnswerSchema).min(1).max(QC_ANSWERS_PER_CALL),
});

const RecordMissInput = z.object({
  project_id: z.string().min(1),
  level: z.literal("image_asset"),
  target_id: z.string().min(1),
  packet_id: z.string().optional(),
  item: z.string().nullable().optional(),
  description: z.string().min(8).max(500),
  cause: z.enum(["checklist_design", "reviewer_judgment", "missing_measurement"]),
  corrective_action: z.string().min(8),
  regression_test: z.string().min(1),
  seen_by: z.string().min(2).max(80),
});

export type DraftAnswer = z.infer<typeof AnswerSchema>;

export interface ErosQcMcpContext {
  store: FileAssetStore;
  project: ProjectFixture;
  reviewerMode: SemanticReviewerMode;
  reviewerConfigurationId: string;
  resolvedModel: string;
  persistAssetQc: boolean;
  allowStaleLineage?: boolean;
  /** v2multi add_qc_answers drafts, scoped to this MCP session (packet_id → answers). */
  answerDrafts: Map<string, DraftAnswer[]>;
  /** Cached images for get_qc_picture after get_qc_packet (target_id → packet). */
  packetImagesByTarget?: Map<string, { packetId: string; images: QcPacketImageEvidence[] }>;
  recordUsage?: (tool: string) => void;
}

export function thumbPictureMeta(img: QcPacketImageEvidence) {
  const maxPx = maxPxForQcPicture(img.role, img.label);
  const thumb = fitInsideReviewPicture(img.bytes, maxPx, "jpeg");
  return {
    role: img.role,
    label: img.label,
    asset_id: img.assetId,
    sha256: img.sha256,
    mime_type: thumb.mimeType,
    display_width: thumb.width,
    display_height: thumb.height,
    original_width: thumb.originalWidth,
    original_height: thumb.originalHeight,
    thumbnailed: thumb.thumbnailed,
    max_edge_px: thumb.maxEdgePx,
    data_base64: thumb.bytes.toString("base64"),
  };
}

/** MCP tool result: metadata JSON text + image content block for vision clients. */
export function buildGetQcPictureContent(pictureIndex: number, img: QcPacketImageEvidence) {
  const meta = thumbPictureMeta(img);
  const { data_base64, mime_type, ...publicMeta } = meta;
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify({ picture_index: pictureIndex, delivery: "mcp_image_content", ...publicMeta }),
      },
      {
        type: "image" as const,
        mimeType: mime_type,
        data: data_base64,
      },
    ],
  };
}

export function mcpConfigJson(): Record<string, unknown> {
  return {
    mcpServers: {
      [EROS_QC_MCP_SERVER_KEY]: {
        type: "http",
        url: "${EROS_MCP_URL}",
        headers: { Authorization: "Bearer ${EROS_TOKEN}" },
      },
    },
  };
}

function packetContext(ctx: ErosQcMcpContext, assetId: string) {
  const asset = ctx.store.getAsset(ctx.project.projectId, assetId);
  const built = getQcPacketForAsset({
    store: ctx.store,
    project: ctx.project,
    asset,
    semanticReviewerMode: "defer_to_agent",
    referenceView: asset.view,
    expressionId: asset.deliverableType === "expression_set" ? asset.view : undefined,
  });
  return { asset, built };
}

function semanticItemIds(built: ReturnType<typeof getQcPacketForAsset>): Set<string> {
  return new Set(
    built.checklist
      .filter((entry) => entry.checkable && entry.kind !== "technical")
      .map((entry) => entry.item),
  );
}

export function mergeAnswers(drafted: DraftAnswer[], incoming: DraftAnswer[]): DraftAnswer[] {
  const map = new Map<string, DraftAnswer>();
  for (const a of drafted) map.set(a.item, a);
  for (const a of incoming) map.set(a.item, a);
  return [...map.values()];
}

export function buildGetQcPacketPayload(ctx: ErosQcMcpContext, input: z.infer<typeof GetPacketInput>) {
  if (input.project_id !== ctx.project.projectId) {
    throw new Error("project_id mismatch");
  }
  const { asset, built } = packetContext(ctx, input.target_id);
  if (!ctx.packetImagesByTarget) ctx.packetImagesByTarget = new Map();
  ctx.packetImagesByTarget.set(input.target_id, { packetId: built.packet.packetId, images: built.images });
  const pictures = built.images.map((img, picture_index) => ({
    picture_index,
    role: img.role,
    label: img.label,
    asset_id: img.assetId,
    sha256: img.sha256,
    fetch_with: "get_qc_picture",
  }));
  return {
    packet_id: built.packet.packetId,
    level: "image_asset",
    target_id: asset.assetId,
    sha256: asset.sha256,
    task_type: built.taskType,
    checklist_version: built.checklistVersion,
    checklist: built.checklist,
    technical: built.technical,
    world_bible: built.worldBible,
    world_bible_qc: built.worldBibleQc,
    // Only this task's rules (common + e.g. prop.md for a prop): never another task's checklist.
    review_rules: reviewRulesForTask(resolveTaskQcMetadata(asset.deliverableType).taskType),
    pictures,
    semantic_reviewer_mode: "claude_code_opus",
    resolved_model: ctx.resolvedModel,
    saw_generation_prompt: false,
    drafted_answers: ctx.answerDrafts.get(built.packet.packetId)?.length ?? 0,
  };
}

export function buildErosQcMcpServer(ctx: ErosQcMcpContext): McpServer {
  const server = new McpServer(
    { name: "eros-qc", version: "0.1.0" },
    {
      instructions: [
        "EROS independent image QC (v2multi-aligned for still assets).",
        "Use get_qc_packet (metadata), get_qc_picture for each picture_index, then record_qc_verdict.",
        "Never use the generation prompt. Answer only semantic checkable items; technical items are server-measured.",
        `get_qc_picture returns metadata text plus an MCP image content block (JPEG; target max ${QC_PICTURES.keyPx}px, reference/crops max ${QC_PICTURES.refPx}px); sha256 is the full stored asset.`,
      ].join(" "),
    },
  );

  server.registerTool(
    "get_qc_packet",
    {
      title: "Get QC packet",
      description: "Checklist, technical measurements, world bible, and picture indices (fetch each with get_qc_picture).",
      inputSchema: GetPacketInput,
    },
    async (args) => {
      ctx.recordUsage?.("get_qc_packet");
      const input = GetPacketInput.parse(args);
      try {
        const payload = buildGetQcPacketPayload(ctx, input);
        return { content: [{ type: "text" as const, text: JSON.stringify(payload) }] };
      } catch (error) {
        // Surface the real reason (e.g. a QcPacketIdentityError binding refusal), not a blanket "project_id mismatch".
        const message = error instanceof Error ? error.message : "Packet could not be built.";
        return { content: [{ type: "text" as const, text: JSON.stringify({ refused: true, message }) }], isError: true };
      }
    },
  );

  server.registerTool(
    "get_qc_picture",
    {
      title: "Get QC picture",
      description: "One thumbnailed picture from the current packet (call get_qc_packet first).",
      inputSchema: GetPictureInput,
    },
    async (args) => {
      ctx.recordUsage?.("get_qc_picture");
      const input = GetPictureInput.parse(args);
      if (input.project_id !== ctx.project.projectId) {
        return { content: [{ type: "text" as const, text: JSON.stringify({ refused: true, message: "project_id mismatch." }) }], isError: true };
      }
      const cached = ctx.packetImagesByTarget?.get(input.target_id);
      if (!cached || cached.packetId !== input.packet_id) {
        return { content: [{ type: "text" as const, text: JSON.stringify({ refused: true, message: "Call get_qc_packet first or packet_id is stale." }) }], isError: true };
      }
      const img = cached.images[input.picture_index];
      if (!img) {
        return { content: [{ type: "text" as const, text: JSON.stringify({ refused: true, message: "Invalid picture_index." }) }], isError: true };
      }
      return buildGetQcPictureContent(input.picture_index, img);
    },
  );

  server.registerTool(
    "add_qc_answers",
    {
      title: "Add QC answers",
      description: "Store semantic answers ahead of record_qc_verdict (v2multi draft pattern).",
      inputSchema: AddAnswersInput,
    },
    async (args) => {
      ctx.recordUsage?.("add_qc_answers");
      const input = AddAnswersInput.parse(args);
      if (input.project_id !== ctx.project.projectId) {
        return { content: [{ type: "text" as const, text: JSON.stringify({ refused: true, message: "project_id mismatch." }) }], isError: true };
      }
      const { built } = packetContext(ctx, input.target_id);
      if (built.packet.packetId !== input.packet_id) {
        return { content: [{ type: "text" as const, text: JSON.stringify({ refused: true, message: "Stale packet_id." }) }], isError: true };
      }
      const allowed = semanticItemIds(built);
      const filtered = input.answers.filter((a) => allowed.has(a.item));
      const prev = ctx.answerDrafts.get(input.packet_id) ?? [];
      const merged = mergeAnswers(prev, filtered);
      ctx.answerDrafts.set(input.packet_id, merged);
      const left = [...allowed].filter((id) => !merged.some((a) => a.item === id)).length;
      return {
        content: [{
          type: "text" as const,
          text: JSON.stringify({
            packet_id: input.packet_id,
            stored: merged.length,
            left,
            next: left ? "Send more answers or record_qc_verdict with remaining items." : "All semantic items answered; call record_qc_verdict.",
          }),
        }],
      };
    },
  );

  server.registerTool(
    "record_qc_verdict",
    {
      title: "Record QC verdict",
      description: "Submit qc-reviewer semantic answers; server validates and persists append-only.",
      inputSchema: RecordVerdictInput,
    },
    async (args) => {
      ctx.recordUsage?.("record_qc_verdict");
      const input = RecordVerdictInput.parse(args);
      const { asset, built } = packetContext(ctx, input.targetId);
      if (built.packet.packetId !== input.packetId) {
        return { content: [{ type: "text" as const, text: JSON.stringify({ refused: true, message: "Stale packet_id." }) }], isError: true };
      }
      const allowed = semanticItemIds(built);
      const drafted = ctx.answerDrafts.get(input.packetId) ?? [];
      const answers = mergeAnswers(drafted, input.answers).filter((a) => allowed.has(a.item));
      try {
        const recorded = recordIndependentQcVerdict(
          ctx.store,
          {
            project: ctx.project,
            assetId: asset.assetId,
            packetId: input.packetId,
            checklistVersion: built.checklistVersion,
            sha256: asset.sha256,
            reviewer: "qc-reviewer",
            reviewerMode: ctx.reviewerMode,
            reviewerConfigurationId: ctx.reviewerConfigurationId,
            answers,
            referenceView: asset.deliverableType.includes("reference") ? asset.view : undefined,
            expressionId: asset.deliverableType === "expression_set" ? asset.view : undefined,
          },
          {
            persistAssetQc: ctx.persistAssetQc,
            allowStaleLineage: ctx.allowStaleLineage === true || ctx.persistAssetQc === false,
          },
        );
        ctx.answerDrafts.delete(input.packetId);
        if (ctx.persistAssetQc) writeQcRepairs(ctx.store.projectDir(ctx.project.projectId), asset.assetId, answers);
        ctx.recordUsage?.("record_qc_verdict:ok");
        return {
          content: [{
            type: "text" as const,
            text: JSON.stringify({
              ok: true,
              submission_id: recorded.submissionId,
              verdict: recorded.report.verdict,
              workflow_state: recorded.report.workflowState,
              packet_id: recorded.packetId,
              drafted: drafted.length,
            }),
          }],
        };
      } catch (error) {
        const message = error instanceof QcVerdictRefusal ? error.message : error instanceof Error ? error.message : String(error);
        return { content: [{ type: "text" as const, text: JSON.stringify({ refused: true, message }) }], isError: true };
      }
    },
  );

  server.registerTool(
    "record_qc_miss",
    {
      title: "Record QC miss",
      description: "Record a flaw a human saw after QC passed (append-only miss log).",
      inputSchema: RecordMissInput,
    },
    async (args) => {
      ctx.recordUsage?.("record_qc_miss");
      const input = RecordMissInput.parse(args);
      if (input.project_id !== ctx.project.projectId) {
        return { content: [{ type: "text" as const, text: JSON.stringify({ refused: true, message: "project_id mismatch." }) }], isError: true };
      }
      const { asset, built } = packetContext(ctx, input.target_id);
      const miss = recordQcMiss(ctx.store.projectDir(ctx.project.projectId), {
        assetId: asset.assetId,
        packetId: input.packet_id ?? built.packet.packetId,
        item: input.item ?? null,
        description: `${input.description} (seen by ${input.seen_by})`,
        cause: input.cause,
        correctiveAction: input.corrective_action,
        regressionTest: input.regression_test,
      });
      return {
        content: [{
          type: "text" as const,
          text: JSON.stringify({ miss_id: randomUUID(), recorded_at: miss.recordedAt, asset_id: miss.assetId, packet_id: miss.packetId }),
        }],
      };
    },
  );

  return server;
}