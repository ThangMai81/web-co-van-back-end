import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const entry = fileURLToPath(new URL("../src/index.js", import.meta.url));

// Back-end giả tối thiểu
const backend = http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "application/json" });
  if (req.url.startsWith("/api/programs")) return res.end(JSON.stringify({ data: [{ _id: "p1", slug: "fansipan", title: "Fansipan", category: "leo-nui", status: "upcoming", registration: { isOpen: true, seatsTotal: 10, seatsTaken: 2 } }] }));
  if (req.url.startsWith("/api/inquiries")) return res.end(JSON.stringify({ data: [] }));
  res.end(JSON.stringify({ data: [] }));
});
let apiUrl;
const procs = [];

/** Khởi chạy MCP ở chế độ HTTP, chờ dòng log có cổng. */
function startMcp(env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [entry, "--http"], {
      env: { ...process.env, SUNSHINE_API_URL: apiUrl, SUNSHINE_HTTP_PORT: "0", PORT: "", ...env },
      stdio: ["ignore", "ignore", "pipe"],
    });
    procs.push(child);
    let log = "";
    child.stderr.on("data", (d) => {
      log += d;
      const m = log.match(/http:\/\/[\d.]+:(\d+)\/mcp/);
      if (m) resolve({ child, url: `http://127.0.0.1:${m[1]}` });
    });
    child.on("exit", (code) => reject(Object.assign(new Error(log), { code })));
  });
}

before(async () => {
  await new Promise((r) => backend.listen(0, "127.0.0.1", r));
  apiUrl = `http://127.0.0.1:${backend.address().port}`;
});
after(() => {
  procs.forEach((p) => p.kill());
  backend.close();
});

async function client(url, token) {
  const transport = new StreamableHTTPClientTransport(new URL(url + "/mcp"), {
    requestInit: token ? { headers: { Authorization: `Bearer ${token}` } } : {},
  });
  const c = new Client({ name: "http-test", version: "0" });
  await c.connect(transport);
  return c;
}

test("public HTTP mode serves tools and health without token", async () => {
  const { url } = await startMcp({ SUNSHINE_ADMIN: "" });
  const health = await (await fetch(url + "/health")).json();
  assert.equal(health.ok, true);
  assert.equal(health.admin, false);
  const c = await client(url);
  const names = (await c.listTools()).tools.map((t) => t.name);
  assert.ok(names.includes("get_registration_status"));
  assert.ok(!names.includes("list_inquiries"));
  const r = await c.callTool({ name: "list_programs", arguments: {} });
  assert.equal(JSON.parse(r.content[0].text).programs[0].registration.seatsLeft, 8);
  await c.close();
});

test("admin HTTP mode refuses to start without token", async () => {
  await assert.rejects(startMcp({ SUNSHINE_ADMIN: "true", SUNSHINE_HTTP_TOKEN: "" }), (err) => {
    assert.equal(err.code, 1);
    assert.match(err.message, /SUNSHINE_HTTP_TOKEN/);
    return true;
  });
});

test("token is enforced and admin tools available with it", async () => {
  const { url } = await startMcp({ SUNSHINE_ADMIN: "true", SUNSHINE_HTTP_TOKEN: "s3cret" });
  const init = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "x", version: "0" } } };
  const headers = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
  let res = await fetch(url + "/mcp", { method: "POST", headers, body: JSON.stringify(init) });
  assert.equal(res.status, 401);
  res = await fetch(url + "/mcp", { method: "POST", headers: { ...headers, Authorization: "Bearer wrong" }, body: JSON.stringify(init) });
  assert.equal(res.status, 401);
  const c = await client(url, "s3cret");
  const names = (await c.listTools()).tools.map((t) => t.name);
  assert.ok(names.includes("list_inquiries"));
  await c.close();
});

test("rejects foreign browser origins and bad JSON", async () => {
  const { url } = await startMcp({ SUNSHINE_ADMIN: "", SUNSHINE_HTTP_ORIGINS: "https://sunshinecenter.vn" });
  const headers = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
  let res = await fetch(url + "/mcp", { method: "POST", headers: { ...headers, Origin: "https://evil.example" }, body: "{}" });
  assert.equal(res.status, 403);
  res = await fetch(url + "/mcp", { method: "OPTIONS", headers: { Origin: "https://sunshinecenter.vn" } });
  assert.equal(res.status, 204);
  assert.equal(res.headers.get("access-control-allow-origin"), "https://sunshinecenter.vn");
  res = await fetch(url + "/mcp", { method: "POST", headers, body: "{not json" });
  assert.equal(res.status, 400);
  res = await fetch(url + "/mcp", { method: "GET" });
  assert.equal(res.status, 405);
});
