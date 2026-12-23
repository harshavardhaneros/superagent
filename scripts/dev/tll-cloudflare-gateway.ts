/**
 * Single origin for Cloudflare quick tunnel on :4185:
 * - QC gallery static files (/, index.html, data.json, assets/*.jpg)
 * - Everything else proxied to EROS Studio on :4173 (/the-last-letter, /api/*, review assets)
 */
import { createServer } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { join, normalize } from "node:path";
import { request as httpRequest } from "node:http";

const PORT = Number(process.env.TLL_GATEWAY_PORT ?? 4185);
const STUDIO = process.env.TLL_STUDIO_ORIGIN ?? "http://127.0.0.1:4173";
const STATIC_ROOT = process.env.TLL_GALLERY_ROOT ?? "dist/tll-qc-gallery";

function safeStaticPath(urlPath: string): string | null {
  const rel = urlPath === "/" ? "/index.html" : urlPath;
  const file = normalize(join(STATIC_ROOT, rel));
  if (!file.startsWith(normalize(STATIC_ROOT))) return null;
  if (!existsSync(file) || !statSync(file).isFile()) return null;
  return file;
}

function contentType(path: string): string {
  if (path.endsWith(".html")) return "text/html; charset=utf-8";
  if (path.endsWith(".json")) return "application/json; charset=utf-8";
  if (path.endsWith(".jpg") || path.endsWith(".jpeg")) return "image/jpeg";
  if (path.endsWith(".css")) return "text/css; charset=utf-8";
  if (path.endsWith(".js")) return "text/javascript; charset=utf-8";
  return "application/octet-stream";
}

function proxyToStudio(req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse, urlPath: string) {
  const target = new URL(urlPath, STUDIO);
  const headers = { ...req.headers, host: target.host };
  const proxied = httpRequest(
    {
      protocol: target.protocol,
      hostname: target.hostname,
      port: target.port,
      path: target.pathname + target.search,
      method: req.method,
      headers,
    },
    (up) => {
      res.writeHead(up.statusCode ?? 502, up.headers);
      up.pipe(res);
    },
  );
  proxied.on("error", () => {
    res.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
    res.end("Studio on 4173 is not reachable from the gateway.");
  });
  req.pipe(proxied);
}

createServer((req, res) => {
  const urlPath = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`).pathname;
  const staticFile = safeStaticPath(urlPath);
  if (req.method === "GET" && staticFile) {
    res.writeHead(200, { "content-type": contentType(staticFile) });
    createReadStream(staticFile).pipe(res);
    return;
  }
  proxyToStudio(req, res, (req.url ?? "/"));
}).listen(PORT, "127.0.0.1", () => {
  console.log(JSON.stringify({ gateway: `http://127.0.0.1:${PORT}`, staticRoot: STATIC_ROOT, studio: STUDIO }, null, 2));
});