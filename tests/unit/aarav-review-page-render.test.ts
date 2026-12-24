import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { reviewPacket } from "../../src/review/decisions.ts";
import { renderReviewPage } from "../../src/review/page.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { needsLocalData } from "../helpers/local-data.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/aarav-demo/project.json", "utf8")));
const NEEDS_REVIEW = ["ast_a81bb496-217f-48e4-ba7d-25d8f782de37", "ast_5ee95253-0ceb-4a06-a6be-cdb02222b616"] as const;
const QC_PASS = ["ast_cfa448a7-5ebc-43b8-929e-6187ca3cf4ae", "ast_ff249c94-b27c-41d7-a69f-ce50e835fa84"] as const;

function storeForReviewPage(): FileAssetStore {
  const root = mkdtempSync(join(tmpdir(), "aarav-review-page-"));
  cpSync(join("outputs", "AARAV_DEMO"), join(root, "AARAV_DEMO"), { recursive: true });
  const store = new FileAssetStore(root);
  for (const assetId of [...NEEDS_REVIEW, ...QC_PASS]) {
    if (NEEDS_REVIEW.includes(assetId as typeof NEEDS_REVIEW[number])) {
      store.setApproval("AARAV_DEMO", assetId, { state: "pending" });
    }
  }
  return store;
}

function articleFor(html: string, assetId: string): string {
  const start = html.indexOf(`<code>${assetId}</code>`);
  assert.ok(start >= 0, `missing asset ${assetId}`);
  const articleStart = html.lastIndexOf("<article", start);
  const articleEnd = html.indexOf("</article>", start);
  return html.slice(articleStart, articleEnd);
}

test("Aarav main review page never shows raw QC fail badge on reference views needing human review", needsLocalData("outputs/AARAV_DEMO"), () => {
  const store = storeForReviewPage();
  const packet = reviewPacket(store, "AARAV_DEMO", project);
  const html = renderReviewPage({ projectId: "AARAV_DEMO", ...packet, live: true });
  assert.match(html, /Studio QC display/);
  for (const assetId of NEEDS_REVIEW) {
    const section = articleFor(html, assetId);
    assert.match(section, /NEEDS HUMAN REVIEW/);
    assert.equal(section.includes('class="qc qc-fail"'), false);
    assert.equal(section.includes("Overall: QC fail"), false);
    assert.equal(section.includes(">needs_person<"), false);
  }
  for (const assetId of QC_PASS) {
    const section = articleFor(html, assetId);
    assert.match(section, /QC PASS/);
    assert.equal(section.includes('class="qc qc-fail"'), false);
  }
});