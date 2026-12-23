/** Seeds a temp THE_LAST_LETTER store and starts review server for manual/browser verification. */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { patternedPng } from "../../src/image/png.ts";
import { semanticItems } from "../../src/qc/semantic-reviewer.ts";
import { startReviewServer } from "../../src/review/server.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { runCharacterDesign } from "../../src/workflows/run.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const port = Number(process.env.STUDIO_PORT ?? 4175);
const root = process.env.EROS_OUTPUT_ROOT ?? mkdtempSync(join(tmpdir(), "tll-browser-"));
const store = new FileAssetStore(root);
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
    instruction: "browser-seed",
    answers: semanticItems(request.checklist).map((item) => ({
      item: item.item,
      answer: "pass" as const,
      evidence: "Browser seed mock QC pass with labelled evidence.",
      confidence: 0.95,
    })),
  }),
};

for (const characterCode of ["CHAR_KAVYA", "CHAR_ARJUN"]) {
  await runCharacterDesign({ project, characterCode, candidateCount: 3, maxAttempts: 1 }, deps);
}
const started = await startReviewServer({ store, projectId: project.projectId, project, port, live: false });
console.log(JSON.stringify({ url: `${started.url}the-last-letter`, outputRoot: root }, null, 2));
await new Promise(() => {});