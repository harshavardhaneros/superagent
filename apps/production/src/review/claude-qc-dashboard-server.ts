import { createServer, type Server } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ProjectFixture } from "../schemas.ts";
import { projectFixtureSchema } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { labelledFaceCropsFromTarget } from "../qc/face-crops.ts";
import { loadClaudeQcDashboardData } from "./claude-qc-dashboard-data.ts";
import { renderClaudeQcDashboardPage } from "./claude-qc-dashboard-page.ts";

export async function startClaudeQcDashboardServer(input: {
  store: FileAssetStore;
  projectId: string;
  fixturePath: string;
  port: number;
  batchId?: string;
  assetIds: string[];
}): Promise<{ server: Server; url: string }> {
  const project = projectFixtureSchema.parse(JSON.parse(readFileSync(input.fixturePath, "utf8")));
  const server = createServer((request, response) => {
    try {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      if (request.method === "GET" && url.pathname === "/") {
        response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        response.end(renderClaudeQcDashboardPage({
          store: input.store,
          project,
          batchId: input.batchId,
          assetIds: input.assetIds,
        }));
        return;
      }
      if (request.method === "GET" && url.pathname === "/api/data") {
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify(loadClaudeQcDashboardData({
          store: input.store,
          project,
          batchId: input.batchId,
          assetIds: input.assetIds,
        })));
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