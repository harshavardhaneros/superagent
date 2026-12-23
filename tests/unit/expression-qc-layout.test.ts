import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { renderExpressionQcPage } from "../../src/review/expression-qc-page.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const store = new FileAssetStore("outputs");

test("dashboard HTML uses two-column max results grid without inline checklist tables on cards", () => {
  const html = renderExpressionQcPage({ store, projectId: "THE_LAST_LETTER", project });
  assert.match(html, /results-grid/);
  assert.match(html, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(html, /table-layout: fixed/);
  assert.match(html, /overflow-wrap: anywhere/);
  assert.doesNotMatch(html, /expand-all/);
  assert.match(html, /v2_simple semantic re-evaluation: preflight only/);
  assert.match(html, /qc-detail-table/);
  const script = html.match(/<script>\n([\s\S]*?)<\/script>\s*<\/body>/)?.[1] ?? "";
  assert.doesNotThrow(() => new Function(script));
});