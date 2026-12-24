import { createServer, type Server } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import type { AssetRecord, ProjectFixture } from "../schemas.ts";
import { projectFixtureSchema } from "../schemas.ts";
import { FileAssetStore } from "../storage/fs-store.ts";
import { readImageCosts } from "../cost/image-costs.ts";
import { labelledFaceCropsFromTarget } from "../qc/face-crops.ts";
import { recordCreativeAcceptance } from "./creative-acceptance.ts";
import { recordReviewDecision, ReviewRefusal, reviewPacket } from "./decisions.ts";
import { IdentityMarkRefusal, recordIdentityMarkVerification } from "./identity-mark-verification.ts";
import { buildReferenceHumanReviewBundle, renderReferenceHumanReviewPage } from "./reference-view-human-panel.ts";
import { isLastLetterProject, recordStudioG1IfReady, selectedDesign, sheetViews } from "../workflows/gates.ts";
import { loadPricingCatalog, quoteImageCall } from "../cost/pricing.ts";
import { quoteVisionReview } from "../qc/gemini-reviewer.ts";
import { PAID_CONFIRM_PHRASES, PaidExecutionAuthRegistry, PaidExecutionRefusal } from "./paid-execution-auth.ts";
import { nextRepairPlan } from "../qc/repair-ladder.ts";
import { readRepairLadder, repairSlotKey } from "../qc/repair-ladder-store.ts";
import { loadExpressionQcDashboardForRequest, renderExpressionQcPage } from "./expression-qc-page.ts";
import { renderReviewPage } from "./page.ts";
import { reviewerHostStatus } from "../qc/reviewer-host.ts";
import { inspectClaudeAuth } from "../qc/claude-code/auth.ts";
import { runOpusImageQc, PILOT_BUDGET_USD } from "../qc/claude-code/run-opus-image-qc.ts";

function readMeeraFixture(): ProjectFixture | undefined {
  return readFixture("fixtures/meera-demo/project.json");
}

function readGatingFixture(): ProjectFixture | undefined {
  return readFixture("fixtures/meera-gating/project.json");
}

function readAaravFixture(): ProjectFixture | undefined {
  return readFixture("fixtures/aarav-demo/project.json");
}

function readLastLetterFixture(): ProjectFixture | undefined {
  return readFixture("fixtures/the-last-letter/project.json");
}

function readFixture(path: string): ProjectFixture | undefined {
  if (!existsSync(path)) return undefined;
  return projectFixtureSchema.parse(JSON.parse(readFileSync(path, "utf8")));
}

function findReviewAsset(store: FileAssetStore, projectIds: string[], assetId: string): AssetRecord {
  for (const projectId of projectIds) {
    try {
      return store.getAsset(projectId, assetId);
    } catch {
      continue;
    }
  }
  throw new Error(`Asset ${assetId} was not found.`);
}

export async function startReviewServer(input: {
  store: FileAssetStore;
  projectId: string;
  project?: ProjectFixture;
  port?: number;
  live?: boolean;
  /** Live + --confirm-paid: provider wired, but spend still needs a per-operation grant. */
  paidExecutionCapable?: boolean;
  paidAuth?: PaidExecutionAuthRegistry;
  onApproved?: (asset: AssetRecord, project: ProjectFixture) => Promise<{ stage: string; message: string; generated: string[] } | void>;
  onStageAction?: (input: { action: string; characterCode: string; project: ProjectFixture }) => Promise<{ stage: string; message: string; generated: string[] } | void>;
  onRepairLadder?: (input: { project: ProjectFixture; characterCode: string; view: string }) => Promise<{ status: string; message: string }>;
}): Promise<{ server: Server; url: string }> {
  const server = createServer((request, response) => {
    try {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    if (request.method === "GET" && url.pathname === "/aarav/reference-qc-review") {
      const project = readAaravFixture();
      if (!project) {
        response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        response.end("Aarav fixture not found.");
        return;
      }
      const bundle = buildReferenceHumanReviewBundle(input.store, project);
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(renderReferenceHumanReviewPage(bundle));
      return;
    }
    const cropMatch = url.pathname.match(/^\/assets\/(ast_[^/]+)\/crops\/(screen-left|screen-right)\.png$/);
    if (request.method === "GET" && cropMatch) {
      try {
        const asset = findReviewAsset(input.store, [input.projectId, "AARAV_DEMO"], cropMatch[1]!);
        const crops = labelledFaceCropsFromTarget(input.store.readBytes(asset));
        const side = cropMatch[2] === "screen-left" ? "SCREEN-LEFT" : "SCREEN-RIGHT";
        const found = crops.find((c) => c.label === side);
        if (!found) throw new Error("Crop unavailable.");
        response.writeHead(200, { "content-type": "image/png" });
        response.end(found.bytes);
      } catch (error) {
        response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        response.end(error instanceof Error ? error.message : "Crop missing.");
      }
      return;
    }
    if (request.method === "GET" && (url.pathname === "/the-last-letter/expression-qc" || url.pathname === "/the-last-letter/expression-qc/data")) {
      const project = readLastLetterFixture();
      if (!project) {
        response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        response.end("Last Letter fixture missing.");
        return;
      }
      const batchId = url.searchParams.get("batch") ?? undefined;
      if (url.pathname.endsWith("/data")) {
        const payload = loadExpressionQcDashboardForRequest({ store: input.store, projectId: "THE_LAST_LETTER", project, batchId });
        response.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
        response.end(JSON.stringify(payload));
        return;
      }
      response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      response.end(renderExpressionQcPage({ store: input.store, projectId: "THE_LAST_LETTER", project, batchId }));
      return;
    }
    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/meera" || url.pathname === "/meera-gating" || url.pathname === "/aarav" || url.pathname === "/the-last-letter")) {
      const projectId = url.pathname === "/meera" ? "MEERA_DEMO" : url.pathname === "/meera-gating" ? "MEERA_GATING" : url.pathname === "/aarav" ? "AARAV_DEMO" : url.pathname === "/the-last-letter" ? "THE_LAST_LETTER" : input.projectId;
      const project = url.pathname === "/meera" ? readMeeraFixture() : url.pathname === "/meera-gating" ? readGatingFixture() : url.pathname === "/aarav" ? readAaravFixture() : url.pathname === "/the-last-letter" ? readLastLetterFixture() : input.project;
      if ((url.pathname === "/meera" || url.pathname === "/meera-gating" || url.pathname === "/aarav" || url.pathname === "/the-last-letter") && !project) {
        response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        response.end("That character fixture is not stored.");
        return;
      }
      const packet = reviewPacket(input.store, projectId, project);
      const approved = new Set(input.store.listAssets(projectId).filter((asset) => asset.approval.state === "approved").map((asset) => asset.assetId));
      const costs = readImageCosts(input.store.projectDir(projectId), approved);
      const capacity = url.pathname === "/aarav" ? readImageCosts(input.store.projectDir("FIRST_LIGHT_DEMO")) : undefined;
      const character = project?.characters[0];
      const overview = url.pathname === "/aarav" && character
        ? `${character.name}, ${character.ageYears}, ${character.presentation}. ${character.skinTone} skin. ${character.faceShape} face. ${character.eyes}. ${character.hair}. ${character.build}. ${character.marks.map((mark) => `${mark.description} on the own-${mark.ownSide} ${mark.placement}`).join("; ")}. ${character.appearance} This is a demonstration brief, not a production-approved character.`
        : undefined;
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(renderReviewPage({
        projectId,
        ...packet,
        savedAssetId: url.searchParams.get("saved") ?? undefined,
        overview,
        costs,
        capacity,
        live: input.live === true,
        paidExecutionCapable: input.paidExecutionCapable === true,
        paidRepairConfirmPhrase: PAID_CONFIRM_PHRASES.repair,
        paidGenerationConfirmPhrase: PAID_CONFIRM_PHRASES.generation,
        g1Eligibility: packet.g1Eligibility,
        stageSnapshot: packet.stageSnapshot,
      }));
      return;
    }
    const assetMatch = url.pathname.match(/^\/assets\/(ast_[^/]+)\/image\.png$/);
    if (request.method === "GET" && assetMatch) {
      try {
        const asset = findReviewAsset(input.store, [input.projectId, "MEERA_DEMO", "MEERA_GATING", "AARAV_DEMO", "THE_LAST_LETTER"], assetMatch[1]!);
        response.writeHead(200, { "content-type": asset.mimeType });
        response.end(input.store.readBytes(asset));
      } catch (error) {
        response.writeHead(404, { "content-type": "application/json" });
        response.end(JSON.stringify({ error: error instanceof Error ? error.message : "Missing image." }));
      }
      return;
    }
    if (request.method === "POST" && url.pathname === "/api/views/generate") {
      response.writeHead(409, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: "This review server does not call Nano Banana from that route. Approve a QC-pass design on a live studio server, or run the reference-sheet command separately." }));
      return;
    }
    if (request.method === "GET" && url.pathname === "/api/repair-ladder/preflight") {
      const projectId = url.searchParams.get("projectId") === "THE_LAST_LETTER" ? "THE_LAST_LETTER" : input.projectId;
      const characterCode = url.searchParams.get("characterCode") ?? "";
      const view = url.searchParams.get("view") ?? "";
      const slotKey = repairSlotKey(characterCode, view);
      const catalog = loadPricingCatalog();
      const imageQuote = quoteImageCall({ catalog, modelId: "gemini-nano-banana-3", imageSize: "1K", referenceImageCount: 1 });
      const visionQuote = quoteVisionReview({ imageCount: 4, textTokens: 2500, model: "gemini-3.1-pro-preview" });
      // Ladder files are keyed by deliverable type; the paid-execution grant keeps the bare character:view key.
      const ladder = readRepairLadder(input.store.projectDir(projectId), repairSlotKey(characterCode, view, "character_reference_sheet"));
      const plan = ladder
        ? nextRepairPlan({ verdict: "fail", record: ladder, responseLost: false, executionAuthorized: false })
        : { action: "repeat_same_request" as const, reason: "No ladder yet.", callProvider: false };
      const inFlight = input.paidAuth?.preflightRepair(projectId, slotKey).inFlight ?? false;
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({
        dryRun: true,
        paidExecutionRequired: input.paidExecutionCapable === true,
        confirmPhrase: PAID_CONFIRM_PHRASES.repair,
        slotKey,
        ladderPhase: ladder?.phase ?? "missing",
        completedAttempts: ladder?.completedAttempts ?? 0,
        maxAttempts: ladder?.maxAttempts ?? 4,
        nextPlan: plan,
        inFlight,
        estimate: {
          imageReserveUsd: imageQuote.reserveUsd,
          visionReserveUsd: visionQuote.usd.toFixed(8),
          maxImageCalls: 2,
          maxVisionCalls: 2,
        },
      }));
      return;
    }
    if (request.method === "POST" && url.pathname === "/api/paid-execution/authorize") {
      const chunks: Buffer[] = [];
      request.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
      request.on("end", () => {
        try {
          if (!input.paidExecutionCapable || !input.paidAuth) {
            response.writeHead(409, { "content-type": "application/json" });
            response.end(JSON.stringify({ error: "Paid execution is not enabled on this server." }));
            return;
          }
          const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
            projectId?: string;
            reviewer?: string;
            scope?: "repair" | "generation";
            confirmPhrase?: string;
            characterCode?: string;
            view?: string;
          };
          const projectId = body.projectId === "THE_LAST_LETTER" ? body.projectId : input.projectId;
          const scope = body.scope ?? "repair";
          if (scope !== "repair" && scope !== "generation") {
            response.writeHead(400, { "content-type": "application/json" });
            response.end(JSON.stringify({ error: "Unsupported scope." }));
            return;
          }
          const slotKey = body.characterCode && body.view ? repairSlotKey(body.characterCode, body.view) : undefined;
          const grant = input.paidAuth.issue({
            projectId,
            reviewer: body.reviewer ?? "",
            scope,
            confirmPhrase: body.confirmPhrase ?? "",
            slotKey: scope === "repair" ? slotKey : undefined,
          });
          response.writeHead(200, { "content-type": "application/json" });
          response.end(JSON.stringify({ grantId: grant.grantId, expiresAt: grant.expiresAt, scope: grant.scope, slotKey: grant.slotKey }));
        } catch (error) {
          const status = error instanceof PaidExecutionRefusal ? 403 : 400;
          response.writeHead(status, { "content-type": "application/json" });
          response.end(JSON.stringify({ error: error instanceof Error ? error.message : "Authorization refused." }));
        }
      });
      return;
    }
    if (request.method === "POST" && url.pathname === "/api/advance") {
      const chunks: Buffer[] = [];
      request.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
      request.on("end", () => {
        void (async () => {
          try {
            const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as { projectId?: string; grantId?: string; reviewer?: string };
            const projectId = body.projectId === "MEERA_DEMO" || body.projectId === "MEERA_GATING" || body.projectId === "AARAV_DEMO" || body.projectId === "THE_LAST_LETTER" ? body.projectId : input.projectId;
            const fixture = projectId === input.projectId ? input.project : projectId === "MEERA_DEMO" ? readMeeraFixture() : projectId === "MEERA_GATING" ? readGatingFixture() : projectId === "AARAV_DEMO" ? readAaravFixture() : projectId === "THE_LAST_LETTER" ? readLastLetterFixture() : input.project;
            if (!input.live || !input.onApproved || !fixture) {
              response.writeHead(409, { "content-type": "application/json" });
              response.end(JSON.stringify({ error: "This review server is not running live generation." }));
              return;
            }
            if (input.paidExecutionCapable && input.paidAuth) {
              try {
                input.paidAuth.consumeForGeneration({
                  projectId,
                  grantId: body.grantId ?? "",
                  reviewer: body.reviewer ?? "",
                  operationKey: "api_advance",
                });
              } catch (error) {
                const status = error instanceof PaidExecutionRefusal ? 403 : 400;
                response.writeHead(status, { "content-type": "application/json" });
                response.end(JSON.stringify({ error: error instanceof Error ? error.message : "Paid generation not authorized." }));
                return;
              }
            }
            let advance: { stage: string; message: string; generated: string[] } | undefined;
            if (isLastLetterProject(projectId) && fixture) {
              for (const character of fixture.characters) {
                const design = selectedDesign(input.store, projectId, character.code);
                if (!design) continue;
                const linked = sheetViews(input.store, projectId, character.code, design);
                if (linked.length >= 4) continue;
                const result = await input.onApproved?.(design, fixture);
                if (result) advance = result;
              }
            }
            if (!advance) {
              const design = fixture.characters.map((character) => selectedDesign(input.store, projectId, character.code)).find((asset) => asset);
              if (!design) {
                response.writeHead(409, { "content-type": "application/json" });
                response.end(JSON.stringify({ error: "No QC-pass design has a Studio approval, so the next images were not started." }));
                return;
              }
              const result = await input.onApproved?.(design, fixture);
              if (result) advance = result;
            }
            response.writeHead(200, { "content-type": "application/json" });
            response.end(JSON.stringify({ advance }));
          } catch (error) {
            response.writeHead(400, { "content-type": "application/json" });
            response.end(JSON.stringify({ error: error instanceof Error ? error.message : "The next stage did not start." }));
          }
        })();
      });
      return;
    }
    if (request.method === "GET" && url.pathname === "/api/semantic-qc/status") {
      const host = reviewerHostStatus();
      const auth = inspectClaudeAuth();
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({
        host,
        authentication: { mode: auth.authMode, apiKeyConfigured: auth.apiKeyConfigured, canStartChild: auth.canStartChild, blocker: auth.blocker },
        allowClaudeCodeQc: process.env.EROS_ALLOW_CLAUDE_CODE_QC === "1",
        pilotBudgetUsd: PILOT_BUDGET_USD,
      }));
      return;
    }
    if (request.method === "POST" && url.pathname === "/api/semantic-qc/run") {
      const chunks: Buffer[] = [];
      request.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
      request.on("end", () => {
        void (async () => {
          try {
            if (process.env.EROS_ALLOW_CLAUDE_CODE_QC !== "1") {
              throw new ReviewRefusal("Claude Opus QC is disabled (set EROS_ALLOW_CLAUDE_CODE_QC=1).");
            }
            if (!input.paidExecutionCapable && input.live) {
              throw new ReviewRefusal("Semantic QC requires authorized live operator context.");
            }
            const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as { projectId?: string; assetId?: string; reviewer?: string };
            const projectId = body.projectId ?? input.projectId;
            const project = projectId === "THE_LAST_LETTER" ? readLastLetterFixture() : input.project;
            if (!project) throw new ReviewRefusal("Project fixture missing.");
            if (!body.reviewer?.trim()) throw new ReviewRefusal("Reviewer name is required.");
            const result = await runOpusImageQc({
              store: input.store,
              project,
              assetId: body.assetId ?? "",
              persistAssetQc: false,
            });
            response.writeHead(result.ok ? 200 : 409, { "content-type": "application/json" });
            response.end(JSON.stringify(result));
          } catch (error) {
            response.writeHead(error instanceof ReviewRefusal ? 409 : 400, { "content-type": "application/json" });
            response.end(JSON.stringify({ error: error instanceof Error ? error.message : "Semantic QC failed." }));
          }
        })();
      });
      return;
    }
    if (request.method === "GET" && url.pathname === "/api/review-state") {
      const projectId = url.searchParams.get("projectId") === "AARAV_DEMO" ? "AARAV_DEMO" : input.projectId;
      const project = projectId === "AARAV_DEMO" ? readAaravFixture() : input.project;
      const packet = reviewPacket(input.store, projectId, project);
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify(packet));
      return;
    }
    if (request.method === "POST" && url.pathname === "/api/identity-mark-verification") {
      const chunks: Buffer[] = [];
      request.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
      request.on("end", () => {
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as { projectId?: string; assetId?: string; reviewer?: string; outcome?: "mark_correct_own_right" | "mark_wrong_or_absent" | "mark_not_verifiable"; note?: string };
          const projectId = body.projectId === "AARAV_DEMO" ? "AARAV_DEMO" : input.projectId;
          const project = projectId === "AARAV_DEMO" ? readAaravFixture() : input.project;
          if (!project) throw new IdentityMarkRefusal("Project fixture missing.");
          const result = recordIdentityMarkVerification(input.store, {
            project,
            projectId,
            assetId: body.assetId ?? "",
            reviewer: body.reviewer ?? "",
            outcome: body.outcome ?? "mark_not_verifiable",
            note: body.note ?? "",
          });
          response.writeHead(200, { "content-type": "application/json" });
          response.end(JSON.stringify({ record: result.record, assetId: result.asset.assetId, qcStatus: result.asset.qcStatus, workflowState: result.asset.workflowState }));
        } catch (error) {
          const status = error instanceof IdentityMarkRefusal ? 409 : 400;
          response.writeHead(status, { "content-type": "application/json" });
          response.end(JSON.stringify({ error: error instanceof Error ? error.message : "Verification failed." }));
        }
      });
      return;
    }
    if (request.method === "POST" && url.pathname === "/api/creative-acceptance") {
      const chunks: Buffer[] = [];
      request.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
      request.on("end", () => {
        void (async () => {
          try {
            const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
              projectId?: string;
              assetId?: string;
              reviewer?: string;
              reason?: string;
              acknowledgedItemIds?: string[];
            };
            const projectId = body.projectId === "THE_LAST_LETTER" ? body.projectId : input.projectId;
            const fixture = projectId === "THE_LAST_LETTER" ? readLastLetterFixture() : input.project;
            if (!fixture) throw new ReviewRefusal("Project fixture missing.");
            const result = recordCreativeAcceptance(input.store, {
              projectId,
              project: fixture,
              assetId: body.assetId ?? "",
              reviewer: body.reviewer ?? "",
              reason: body.reason ?? "",
              acknowledgedItemIds: body.acknowledgedItemIds ?? [],
            });
            let studioAsset = input.store.setApproval(projectId, result.asset.assetId, { ...result.asset.approval, channel: "studio" });
            recordStudioG1IfReady(input.store, fixture, studioAsset.entityCode, body.reviewer ?? "");
            const packet = reviewPacket(input.store, projectId, fixture);
            response.writeHead(200, { "content-type": "application/json" });
            response.end(JSON.stringify({ assetId: studioAsset.assetId, approval: studioAsset.approval, acceptanceId: result.acceptance.id, auditId: result.audit.id, g1Locked: packet.g1Locked, stageSnapshot: packet.stageSnapshot }));
          } catch (error) {
            const status = error instanceof ReviewRefusal ? 409 : 400;
            response.writeHead(status, { "content-type": "application/json" });
            response.end(JSON.stringify({ error: error instanceof Error ? error.message : "Creative acceptance failed." }));
          }
        })();
      });
      return;
    }
    if (request.method === "POST" && url.pathname === "/api/decisions") {
      const chunks: Buffer[] = [];
      request.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
      request.on("end", () => {
        void (async () => {
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as { projectId?: string; assetId?: string; decision?: "approve" | "reject" | "revision_requested"; reviewer?: string; note?: string };
          const projectId = body.projectId === "MEERA_DEMO" || body.projectId === "MEERA_GATING" || body.projectId === "AARAV_DEMO" || body.projectId === "THE_LAST_LETTER" ? body.projectId : input.projectId;
          const result = recordReviewDecision(input.store, {
            projectId,
            assetId: body.assetId ?? "",
            decision: body.decision ?? "approve",
            reviewer: body.reviewer ?? "",
            note: body.note,
          });
          let studioAsset = input.store.setApproval(projectId, result.asset.assetId, {
            ...result.asset.approval,
            channel: "studio",
            decisionKind: body.decision === "approve" ? "qc_pass" : result.asset.approval.decisionKind,
          });
          if (projectId === "AARAV_DEMO" && body.decision === "approve" && studioAsset.deliverableType === "character_reference_sheet" && studioAsset.entityCode === "AARAV") {
            studioAsset = input.store.setWorkflowState(projectId, studioAsset.assetId, "clear");
          }
          const fixture = projectId === input.projectId ? input.project : projectId === "MEERA_DEMO" ? readMeeraFixture() : projectId === "MEERA_GATING" ? readGatingFixture() : projectId === "AARAV_DEMO" ? readAaravFixture() : projectId === "THE_LAST_LETTER" ? readLastLetterFixture() : input.project;
          if (body.decision === "approve" && fixture) recordStudioG1IfReady(input.store, fixture, studioAsset.entityCode, body.reviewer ?? "");
          const advance = body.decision === "approve" && fixture && input.live && input.onApproved ? await input.onApproved(studioAsset, fixture) : undefined;
          const packet = fixture ? reviewPacket(input.store, projectId, fixture) : undefined;
          response.writeHead(200, { "content-type": "application/json" });
          response.end(JSON.stringify({ assetId: result.asset.assetId, approval: studioAsset.approval, auditId: result.audit.id, advance, g1Eligibility: packet?.g1Eligibility, g1Locked: packet?.g1Locked, stageSnapshot: packet?.stageSnapshot }));
        } catch (error) {
          const status = error instanceof ReviewRefusal ? 409 : 400;
          response.writeHead(status, { "content-type": "application/json" });
          response.end(JSON.stringify({ error: error instanceof Error ? error.message : "Decision failed." }));
        }
        })();
      });
      return;
    }
    if (request.method === "POST" && url.pathname === "/api/repair-ladder") {
      const chunks: Buffer[] = [];
      request.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
      request.on("end", () => {
        void (async () => {
          let projectId = input.projectId;
          try {
            const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
              projectId?: string;
              characterCode?: string;
              view?: string;
              reviewer?: string;
              grantId?: string;
              operatorAck?: boolean;
            };
            projectId = body.projectId === "THE_LAST_LETTER" ? body.projectId : input.projectId;
            const fixture = projectId === "THE_LAST_LETTER" ? readLastLetterFixture() : input.project;
            if (!fixture) throw new ReviewRefusal("Project fixture missing.");
            if (!input.live || !input.onRepairLadder) {
              response.writeHead(409, { "content-type": "application/json" });
              response.end(JSON.stringify({ error: "Live repair generation is off on this server." }));
              return;
            }
            if (!input.paidExecutionCapable || !input.paidAuth) {
              response.writeHead(409, { "content-type": "application/json" });
              response.end(JSON.stringify({ error: "Paid repair requires a paid-capable review server with operator authorization." }));
              return;
            }
            const charCode = body.characterCode ?? "";
            const viewName = body.view ?? "";
            input.paidAuth.consumeForRepair({
              projectId,
              grantId: body.grantId ?? "",
              reviewer: body.reviewer ?? "",
              characterCode: charCode,
              view: viewName,
              operatorAck: body.operatorAck === true,
            });
            try {
              const result = await input.onRepairLadder({
                project: fixture,
                characterCode: charCode,
                view: viewName,
              });
              const packet = reviewPacket(input.store, projectId, fixture);
              response.writeHead(200, { "content-type": "application/json" });
              response.end(JSON.stringify({ ...result, stageSnapshot: packet.stageSnapshot }));
            } finally {
              input.paidAuth.releaseRepair(projectId, charCode, viewName);
            }
          } catch (error) {
            const status = error instanceof PaidExecutionRefusal ? 403 : error instanceof ReviewRefusal ? 409 : 400;
            response.writeHead(status, { "content-type": "application/json" });
            response.end(JSON.stringify({ error: error instanceof Error ? error.message : "Repair ladder failed." }));
          }
        })();
      });
      return;
    }
    if (request.method === "POST" && url.pathname === "/api/stage-action") {
      const chunks: Buffer[] = [];
      request.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
      request.on("end", () => {
        void (async () => {
          try {
            const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as { projectId?: string; action?: string; characterCode?: string; reviewer?: string; grantId?: string };
            const projectId = body.projectId === "THE_LAST_LETTER" ? body.projectId : input.projectId;
            const fixture = projectId === "THE_LAST_LETTER" ? readLastLetterFixture() : input.project;
            if (!input.live || !input.onStageAction || !fixture || body.action !== "generate_expressions" || !body.characterCode) {
              response.writeHead(409, { "content-type": "application/json" });
              response.end(JSON.stringify({ error: "Stage action is not available." }));
              return;
            }
            if (input.paidExecutionCapable && input.paidAuth) {
              try {
                input.paidAuth.consumeForGeneration({
                  projectId,
                  grantId: body.grantId ?? "",
                  reviewer: body.reviewer ?? "",
                  operationKey: `stage_action:${body.action}:${body.characterCode}`,
                });
              } catch (error) {
                const status = error instanceof PaidExecutionRefusal ? 403 : 400;
                response.writeHead(status, { "content-type": "application/json" });
                response.end(JSON.stringify({ error: error instanceof Error ? error.message : "Paid generation not authorized." }));
                return;
              }
            }
            const advance = await input.onStageAction({ action: body.action, characterCode: body.characterCode, project: fixture });
            response.writeHead(200, { "content-type": "application/json" });
            response.end(JSON.stringify({ advance }));
          } catch (error) {
            response.writeHead(400, { "content-type": "application/json" });
            response.end(JSON.stringify({ error: error instanceof Error ? error.message : "Stage action failed." }));
          }
        })();
      });
      return;
    }
    response.writeHead(404, { "content-type": "application/json" });
    response.end(JSON.stringify({ error: "Not found." }));
    } catch (error) {
      if (!response.headersSent) {
        response.writeHead(500, { "content-type": "application/json" });
        response.end(JSON.stringify({ error: error instanceof Error ? error.message : "Review failed." }));
      }
    }
  });
  const host = process.env.EROS_REVIEW_BIND?.trim() || "127.0.0.1";
  await new Promise<void>((resolve) => server.listen(input.port ?? 0, host, resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : input.port;
  const displayHost = host === "0.0.0.0" || host === "::" ? "127.0.0.1" : host;
  return { server, url: `http://${displayHost}:${port}/` };
}
