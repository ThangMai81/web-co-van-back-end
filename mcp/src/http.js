// Chạy MCP qua Streamable HTTP (stateless) để deploy lên server và dùng cho
// chatbot web / fanpage hoặc các client MCP từ xa.
//
//   POST /mcp      — endpoint MCP (JSON-RPC). Cần `Authorization: Bearer <SUNSHINE_HTTP_TOKEN>` nếu đặt token.
//   GET  /health   — kiểm tra sống.

import http from "node:http";
import crypto from "node:crypto";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { buildServer, SERVER_INFO } from "./server.js";

const MAX_BODY_BYTES = 1024 * 1024;

function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

function sendJson(res, status, body, headers = {}) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...headers });
  res.end(JSON.stringify(body));
}

const rpcError = (code, message) => ({ jsonrpc: "2.0", error: { code, message }, id: null });

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      const err = new Error("Body quá lớn");
      err.status = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error("JSON không hợp lệ");
    err.status = 400;
    throw err;
  }
}

/**
 * @param {{port?: number, host?: string, token?: string, admin: boolean, allowedOrigins?: string[]}} opts
 * @returns {Promise<http.Server>}
 */
export function startHttpServer({ port = 3333, host = "127.0.0.1", token = "", admin, allowedOrigins = [] }) {
  if (admin && !token) {
    throw new Error("Chế độ HTTP + quản trị bắt buộc đặt SUNSHINE_HTTP_TOKEN (để không lộ dữ liệu khách).");
  }

  const corsHeaders = (origin) =>
    origin && allowedOrigins.includes(origin)
      ? {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Headers": "Content-Type, Authorization, Mcp-Session-Id, Mcp-Protocol-Version",
          "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
          "Access-Control-Expose-Headers": "Mcp-Session-Id",
          Vary: "Origin",
        }
      : {};

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const origin = req.headers.origin;
    const cors = corsHeaders(origin);

    if (req.method === "OPTIONS") {
      res.writeHead(204, cors);
      return res.end();
    }

    if (url.pathname === "/health" && req.method === "GET") {
      return sendJson(res, 200, { ok: true, name: SERVER_INFO.name, version: SERVER_INFO.version, admin }, cors);
    }

    if (url.pathname !== "/mcp") return sendJson(res, 404, { error: "Not found" }, cors);

    // Trình duyệt từ trang lạ không được gọi (chống DNS rebinding / CSRF); client không phải trình duyệt không gửi Origin.
    if (origin && !allowedOrigins.includes(origin)) {
      return sendJson(res, 403, rpcError(-32000, "Origin không được phép"));
    }

    if (token) {
      const auth = req.headers.authorization || "";
      const presented = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
      if (!presented || !safeEqual(presented, token)) {
        return sendJson(res, 401, rpcError(-32001, "Thiếu hoặc sai token"), { ...cors, "WWW-Authenticate": "Bearer" });
      }
    }

    if (req.method !== "POST") {
      // Chế độ stateless: không có luồng SSE dài hạn / phiên để xoá.
      return sendJson(res, 405, rpcError(-32000, "Chỉ hỗ trợ POST"), { ...cors, Allow: "POST" });
    }

    let body;
    try {
      body = await readJson(req);
    } catch (err) {
      return sendJson(res, err.status || 400, rpcError(-32700, err.message), cors);
    }

    for (const [k, v] of Object.entries(cors)) res.setHeader(k, v);
    const mcp = buildServer({ admin });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => {
      transport.close().catch(() => {});
      mcp.close().catch(() => {});
    });
    try {
      await mcp.connect(transport);
      await transport.handleRequest(req, res, body);
    } catch (err) {
      console.error("[sunshine-center-mcp] lỗi xử lý request:", err);
      if (!res.headersSent) sendJson(res, 500, rpcError(-32603, "Lỗi máy chủ"));
    }
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => resolve(server));
  });
}
