import { randomFillSync } from "node:crypto";
import { createServer } from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { buildErosQcMcpServer, type ErosQcMcpContext } from "./eros-qc-mcp.ts";

export interface EphemeralMcpServer {
  url: string;
  token: string;
  close: () => Promise<void>;
  toolCalls: () => string[];
  verdictRecorded: () => boolean;
}

/** Stateless /mcp for one Claude Code child session. */
export async function startEphemeralQcMcpHttp(ctx: ErosQcMcpContext, port = 0): Promise<EphemeralMcpServer> {
  const token = ctx.store ? Buffer.from(cryptoRandom(32)).toString("base64url") : "";
  const toolLog: string[] = [];
  let verdictOk = false;
  const mcpCtx: ErosQcMcpContext = {
    ...ctx,
    answerDrafts: ctx.answerDrafts ?? new Map(),
    recordUsage: (t) => {
      toolLog.push(t);
      if (t === "record_qc_verdict:ok") verdictOk = true;
    },
  };

  const server = createServer(async (req, res) => {
    if (req.method !== "POST" || !req.url?.startsWith("/mcp")) {
      res.writeHead(req.method === "GET" || req.method === "DELETE" ? 405 : 404);
      res.end();
      return;
    }
    const auth = req.headers.authorization ?? "";
    if (auth !== `Bearer ${token}`) {
      res.writeHead(401, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "unauthorized" }));
      return;
    }
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    let body: unknown = undefined;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
    } catch {
      res.writeHead(400);
      res.end();
      return;
    }
    const mcp = buildErosQcMcpServer(mcpCtx);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => {
      void transport.close();
      void mcp.close();
    });
    await mcp.connect(transport);
    await transport.handleRequest(req, res, body);
  });

  await new Promise<void>((resolve, reject) => {
    server.listen(port, "127.0.0.1", () => resolve());
    server.once("error", reject);
  });
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("MCP server did not bind.");
  const url = `http://127.0.0.1:${addr.port}/mcp`;

  return {
    url,
    token,
    toolCalls: () => [...toolLog],
    verdictRecorded: () => verdictOk,
    close: () => new Promise((resolve) => {
      server.close(() => resolve());
    }),
  };
}

function cryptoRandom(n: number): Uint8Array {
  const b = new Uint8Array(n);
  randomFillSync(b);
  return b;
}