#!/usr/bin/env node
// MCP server cho Sunshine Center.
//   node src/index.js          → stdio (Claude Desktop, Claude Code, Cursor…)
//   node src/index.js --http   → Streamable HTTP (deploy lên server, chatbot web/fanpage)
// Cấu hình bằng biến môi trường, xem README.

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { buildServer, adminFromEnv } from "./server.js";
import { baseUrl } from "./api.js";

const admin = adminFromEnv();
const httpMode = process.argv.includes("--http") || /^(1|true|yes)$/i.test(process.env.SUNSHINE_HTTP || "");

if (httpMode) {
  const { startHttpServer } = await import("./http.js");
  const port = Number(process.env.SUNSHINE_HTTP_PORT || process.env.PORT || 3333);
  const host = process.env.SUNSHINE_HTTP_HOST || (process.env.PORT ? "0.0.0.0" : "127.0.0.1");
  const allowedOrigins = (process.env.SUNSHINE_HTTP_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  try {
    const srv = await startHttpServer({ port, host, token: process.env.SUNSHINE_HTTP_TOKEN || "", admin, allowedOrigins });
    const { port: actual } = srv.address();
    console.error(`[sunshine-center-mcp] HTTP tại http://${host}:${actual}/mcp · API ${baseUrl()} · admin=${admin}`);
  } catch (err) {
    console.error(`[sunshine-center-mcp] không khởi động được: ${err.message}`);
    process.exit(1);
  }
} else {
  await buildServer({ admin }).connect(new StdioServerTransport());
  console.error(`[sunshine-center-mcp] stdio · API ${baseUrl()} · admin=${admin}`);
}
