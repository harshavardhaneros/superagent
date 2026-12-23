/**
 * Live review-server check: seeds temp assets, serves /the-last-letter, fetches HTML,
 * and asserts layout/stage markers (no paid calls). Not a headed browser run.
 */
import { mkdtempSync } from "node:fs";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { patternedPng } from "../../src/image/png.ts";
import { semanticItems } from "../../src/qc/semantic-reviewer.ts";
import { startReviewServer } from "../../src/review/server.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { runCharacterDesign } from "../../src/workflows/run.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "tll-live-check-")));
const deps = {
  store,
  provider: {
    id: "nano-banana" as const,
    modelId: "gemini-nano-banana-3",
    mock: true,
    async generate() {
      return { modelId: "gemini-nano-banana-3", mimeType: "image/png", bytes: patternedPng(), referenceAssetIds: [] };
    },
  },
  imageSize: "1K" as const,
  semanticReviewer: async (request: { checklist: Parameters<typeof semanticItems>[0] }) => ({
    runtimeReady: true,
    instruction: "check",
    answers: semanticItems(request.checklist).map((item) => ({
      item: item.item,
      answer: "pass" as const,
      evidence: item.item === "mark_side"
        ? "The mark is screen-right; she faces the camera, so it is her own left eyebrow scar."
        : "The painted sample shows the required visible fact for this checklist item in the frame.",
      confidence: 0.95,
    })),
  }),
};

for (const characterCode of ["CHAR_KAVYA", "CHAR_ARJUN"]) {
  await runCharacterDesign({ project, characterCode, candidateCount: 3, maxAttempts: 1 }, deps);
}

const started = await startReviewServer({ store, projectId: project.projectId, project, port: 0, live: false });
try {
  const html = await (await fetch(new URL("/the-last-letter", started.url))).text();
  const checks = {
    httpOk: html.length > 500,
    overflowHidden: html.includes("overflow-x: hidden"),
    gridLayout: html.includes("grid-template-columns: repeat(auto-fill, minmax(260px, 1fr))"),
    objectContain: html.includes("object-fit: contain"),
    stageWorkflow: html.includes("Stage workflow"),
    kavyaPresent: html.includes("Kavya"),
    arjunPresent: html.includes("Arjun"),
    blockersPresent: html.includes("blockers") || html.includes("Next:"),
    kavyaCards: (html.match(/CHAR_KAVYA/g) ?? []).length >= 1,
  };
  const api = await fetch(new URL("/api/review-state?projectId=THE_LAST_LETTER", started.url));
  const packet = await api.json() as { stageSnapshot?: { blockers?: string[]; expressionsEligible?: boolean } };
  const kavyaAssetId = store.listAssets(project.projectId).find((a) => a.entityCode === "CHAR_KAVYA" && a.deliverableType === "character_design" && a.qcStatus === "pass")!.assetId;
  const post = await fetch(new URL("/api/decisions", started.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      projectId: project.projectId,
      assetId: kavyaAssetId,
      decision: "approve",
      reviewer: "harsha.studio",
      note: "Automated live-server approval refresh check.",
    }),
  });
  const after = await post.json() as { stageSnapshot?: { characters?: Array<{ characterName?: string; design?: { approved?: boolean } }> }; error?: string };
  const postOk = post.status === 200;
  console.log(JSON.stringify({
    url: `${started.url}the-last-letter`,
    checks,
    allPassed: Object.values(checks).every(Boolean) && postOk && (after.stageSnapshot?.characters?.some((c) => c.design?.approved) === true),
    expressionsBlockedBeforeG1: packet.stageSnapshot?.expressionsEligible === false,
    decisionPostOk: postOk,
    kavyaDesignApprovedAfterPost: postOk && after.stageSnapshot?.characters?.some((c) => c.design?.approved === true),
    note: "Headed browser (laptop/desktop widths) was not available in this environment; this script hits the live review HTTP server instead.",
  }, null, 2));
  if (!Object.values(checks).every(Boolean)) process.exitCode = 1;
} finally {
  await new Promise<void>((resolve) => started.server.close(() => resolve()));
}