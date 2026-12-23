import { createServer, type Server } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { projectFixtureSchema } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { labelledFaceCropsFromTarget } from "../qc/face-crops.ts";
import { loadTllV2ReqcDashboardData } from "./tll-v2-reqc-dashboard-data.ts";
import { renderTllV2ReqcDashboardPage } from "./tll-v2-reqc-dashboard-page.ts";
import { prj1147GalleryPayload, renderPrj1147GalleryPage } from "./prj-1147-gallery-page.ts";

export async function startTllV2ReqcDashboardServer(input: {
  store: FileAssetStore;
  fixturePath: string;
  dryManifestPath: string;
  liveBatchId: string;
  port: number;
}): Promise<{ server: Server; url: string }> {
  const project = projectFixtureSchema.parse(JSON.parse(readFileSync(input.fixturePath, "utf8")));
  const server = createServer((request, response) => {
    try {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      if (request.method === "GET" && url.pathname === "/") {
        const payload = loadTllV2ReqcDashboardData({
          store: input.store,
          project,
          dryManifestPath: input.dryManifestPath,
          liveBatchId: input.liveBatchId,
        });
        response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        response.end(renderTllV2ReqcDashboardPage(payload));
        return;
      }
      if (request.method === "GET" && url.pathname === "/prj1147") {
        const prj = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/PRJ_1147_CALL/project.json", "utf8")));
        response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        response.end(renderPrj1147GalleryPage(prj1147GalleryPayload(input.store, prj)));
        return;
      }
      if (request.method === "GET" && url.pathname === "/api/prj1147") {
        const prj = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/PRJ_1147_CALL/project.json", "utf8")));
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify(prj1147GalleryPayload(input.store, prj)));
        return;
      }
      if (request.method === "GET" && url.pathname === "/api/data") {
        const payload = loadTllV2ReqcDashboardData({
          store: input.store,
          project,
          dryManifestPath: input.dryManifestPath,
          liveBatchId: input.liveBatchId,
        });
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify(payload));
        return;
      }
      const imageMatch = url.pathname.match(/^\/image\/([^/]+)\/(ast_[^/]+)$/);
      if (request.method === "GET" && imageMatch) {
        const [, projectId, assetId] = imageMatch;
        const asset = input.store.getAsset(projectId!, assetId!);
        const dir = join(input.store.projectDir(projectId!), "assets", assetId!);
        const path = existsSync(join(dir, "image.png")) ? join(dir, "image.png") : join(dir, "image.jpg");
        response.writeHead(200, { "content-type": asset.mimeType });
        response.end(readFileSync(path));
        return;
      }
      const cropMatch = url.pathname.match(/^\/crop\/([^/]+)\/(ast_[^/]+)\/(screen-left|screen-right)\.png$/);
      if (request.method === "GET" && cropMatch) {
        const [, projectId, assetId, side] = cropMatch;
        const asset = input.store.getAsset(projectId!, assetId!);
        const crops = labelledFaceCropsFromTarget(input.store.readBytes(asset));
        const label = side === "screen-left" ? "SCREEN-LEFT" : "SCREEN-RIGHT";
        const found = crops.find((c) => c.label === label);
        if (!found) throw new Error("Crop missing.");
        response.writeHead(200, { "content-type": "image/png" });
        response.end(found.bytes);
        return;
      }
      response.writeHead(404, { "content-type": "text/plain" });
      response.end("Not found.");
    } catch (error) {
      response.writeHead(500, { "content-type": "text/plain" });
      response.end(error instanceof Error ? error.message : "Error");
    }
  });
  await new Promise<void>((resolve) => server.listen(input.port, "127.0.0.1", resolve));
  return { server, url: `http://127.0.0.1:${input.port}` };
}