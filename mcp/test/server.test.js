import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

// Back-end giả lập các route của web-co-van-back-end.
const programs = [
  {
    _id: "p1", slug: "fansipan", title: "Chinh Phục Fansipan", category: "leo-nui", status: "upcoming",
    format: "offline", schedule: "12/2026", registration: { isOpen: true, price: 3500000, seatsTotal: 20, seatsTaken: 5, deadline: "2026-12-10T00:00:00Z" },
  },
  { _id: "p2", slug: "trai-he", title: "Trại hè", category: "trai-he", status: "past", format: "offline", schedule: "6/2026", registration: {} },
];
const inquiries = [
  { _id: "i1", name: "An", phone: "0900000000", email: "a@x.vn", age: 30, concern: "su_nghiep_be_tac", status: "new", createdAt: new Date().toISOString() },
  { _id: "i2", name: "Bình", phone: "0900000001", email: "b@x.vn", age: 40, concernDetail: '=HYPERLINK("x"), "gấp"', concern: "lam_cha_me_tot_hon", status: "contacted", createdAt: new Date().toISOString() },
];
const received = [];
let flaky = 0;

const backend = http.createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  received.push({ method: req.method, url: req.url, body: body ? JSON.parse(body) : null });
  const url = new URL(req.url, "http://x");
  const send = (code, data) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(data)); };
  if (url.pathname === "/health") return send(200, { ok: true, uptime: 1 });
  if (url.pathname === "/api/programs" && req.method === "GET") {
    const s = url.searchParams.get("status");
    return send(200, { data: programs.filter((p) => !s || p.status === s) });
  }
  if (url.pathname === "/api/programs/fansipan") return send(200, { data: programs[0] });
  if (url.pathname.startsWith("/api/programs/") && req.method === "PATCH") return send(200, { data: { _id: "p1", ...JSON.parse(body) } });
  if (url.pathname === "/api/coaches") return send(200, { data: [{ slug: "c1", name: "Coach Một", title: "Coach sự nghiệp", focusAreas: ["Sự nghiệp"], isDemo: true }] });
  if (url.pathname === "/api/courses" && req.method === "GET") return send(200, { data: [{ _id: "k1id", slug: "k1", title: "Khóa 1", price: 990000 }] });
  if (url.pathname === "/api/core-values" && req.method === "GET") return send(200, { data: [{ title: "Yêu thương" }] });
  if (url.pathname === "/api/inquiries" && req.method === "GET") return send(200, { success: true, data: inquiries });
  if (url.pathname === "/api/videos" && req.method === "POST") return send(201, { data: JSON.parse(body) });
  if (url.pathname === "/api/testimonials" && req.method === "GET") return send(200, { data: [{ _id: "t1", name: "Chị Hoa", quote: "Tôi đã chữa lành", story: "Sau chuyến Fansipan...", program: { title: "Chinh Phục Fansipan" } }] });
  if (url.pathname === "/api/videos" && req.method === "GET") {
    flaky++;
    if (flaky === 1) return send(503, { message: "waking up" });
    return send(200, { data: [{ _id: "v1", title: "Video", youtubeId: "dQw4w9WgXcQ" }] });
  }
  if (/^\/api\/inquiries\/\w+\/status$/.test(url.pathname) && req.method === "PATCH") {
    if (req.headers.authorization !== "Bearer k3y") return send(401, { message: "Cần quyền quản trị" });
    return send(200, { data: { _id: url.pathname.split("/")[3], name: "An", status: JSON.parse(body).status } });
  }
  if (url.pathname === "/api/programs/missing") return send(404, { message: "Không tìm thấy chương trình" });
  // Ghi dữ liệu khác: trả lại đường dẫn + body để test kiểm tra
  if (req.method !== "GET") return send(200, { data: { path: url.pathname, method: req.method, body: body ? JSON.parse(body) : null } });
  send(404, { message: "not found" });
});

let apiUrl;
const clients = [];

async function connect(admin) {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL("../src/index.js", import.meta.url))],
    env: { ...process.env, SUNSHINE_API_URL: apiUrl, SUNSHINE_ADMIN: admin ? "true" : "", SUNSHINE_RETRY_DELAY_MS: "10", SUNSHINE_ADMIN_KEY: admin ? "k3y" : "" },
    stderr: "ignore",
  });
  const client = new Client({ name: "test", version: "0" });
  await client.connect(transport);
  clients.push(client);
  return client;
}
const parse = (r) => JSON.parse(r.content[0].text);

before(async () => {
  await new Promise((r) => backend.listen(0, "127.0.0.1", r));
  apiUrl = `http://127.0.0.1:${backend.address().port}`;
});
after(async () => {
  await Promise.all(clients.map((c) => c.close()));
  backend.close();
});

test("public mode hides admin tools", async () => {
  const c = await connect(false);
  const names = (await c.listTools()).tools.map((t) => t.name);
  assert.ok(names.includes("list_programs"));
  assert.ok(!names.includes("list_inquiries"));
  assert.ok(!names.includes("update_program"));
});

test("list_programs summarizes seats and price", async () => {
  const c = await connect(false);
  const out = parse(await c.callTool({ name: "list_programs", arguments: { openOnly: true } }));
  assert.equal(out.count, 1);
  assert.equal(out.programs[0].registration.seatsLeft, 15);
  assert.match(out.programs[0].registration.price, /3\.500\.000/);
});

test("errors are reported as tool errors", async () => {
  const c = await connect(false);
  const r = await c.callTool({ name: "get_program", arguments: { slug: "missing" } });
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /404/);
});

test("overview includes core values from db", async () => {
  const c = await connect(false);
  const r = await c.callTool({ name: "get_company_overview", arguments: {} });
  assert.match(r.content[0].text, /Lê Thị Kim Yến/);
  assert.match(r.content[0].text, /- Yêu thương/);
});

test("recommend_offerings ranks matching coach", async () => {
  const c = await connect(false);
  const out = parse(await c.callTool({ name: "recommend_offerings", arguments: { concern: "su_nghiep_be_tac" } }));
  assert.equal(out.upcomingPrograms.length, 1);
  assert.equal(out.suggestedCoaches[0].slug, "c1");
  assert.ok(out.suggestedCoaches[0].matchScore > 0);
});

test("admin: inquiries filter and stats", async () => {
  const c = await connect(true);
  const list = parse(await c.callTool({ name: "list_inquiries", arguments: { status: "new" } }));
  assert.equal(list.total, 1);
  assert.equal(list.inquiries[0].name, "An");
  const stats = parse(await c.callTool({ name: "inquiry_stats", arguments: { days: 7 } }));
  assert.equal(stats.total, 2);
  assert.equal(stats.byAge["25-34"], 1);
});

test("admin: add_video extracts YouTube id; update_program sends PATCH", async () => {
  const c = await connect(true);
  const v = parse(await c.callTool({ name: "add_video", arguments: { title: "T", youtube: "https://youtu.be/dQw4w9WgXcQ?t=3" } }));
  assert.equal(v.youtubeId, "dQw4w9WgXcQ");
  await c.callTool({ name: "update_program", arguments: { id: "p1", featured: true } });
  const last = received.at(-1);
  assert.equal(last.method, "PATCH");
  assert.deepEqual(last.body, { featured: true });
});

test("retries transient 503 then caches GET results", async () => {
  const c = await connect(false);
  const first = parse(await c.callTool({ name: "list_videos", arguments: {} }));
  assert.equal(first[0].url, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  const before = received.filter((r) => r.url === "/api/videos").length;
  await c.callTool({ name: "list_videos", arguments: {} });
  assert.equal(received.filter((r) => r.url === "/api/videos").length, before, "second call served from cache");
  assert.equal(flaky, 2);
});

test("search_sunshine matches without diacritics across types", async () => {
  const c = await connect(false);
  const out = parse(await c.callTool({ name: "search_sunshine", arguments: { query: "fansipan" } }));
  assert.equal(out.programs[0].slug, "fansipan");
  assert.equal(out.testimonials[0].name, "Chị Hoa");
  const out2 = parse(await c.callTool({ name: "search_sunshine", arguments: { query: "chua lanh" } }));
  assert.equal(out2.testimonials.length, 1);
  const none = parse(await c.callTool({ name: "search_sunshine", arguments: { query: "khongtontai" } }));
  assert.equal(none.total, 0);
});

test("admin: update_inquiry_status sends admin key", async () => {
  const c = await connect(true);
  const out = parse(await c.callTool({ name: "update_inquiry_status", arguments: { id: "i1", status: "contacted" } }));
  assert.equal(out.status, "Đã liên hệ");
  const bad = await c.callTool({ name: "update_inquiry_status", arguments: { id: "i1", status: "done" } });
  assert.equal(bad.isError, true);
});

test("get_registration_status flags deadline within 7 days", async () => {
  const c = await connect(false);
  const out = parse(await c.callTool({ name: "get_registration_status", arguments: { asOf: "2026-12-05T00:00:00Z" } }));
  assert.equal(out.open, 1);
  const p = out.programs[0];
  assert.equal(p.seatsLeft, 15);
  assert.equal(p.fillRate, "25%");
  assert.equal(p.daysToDeadline, 5);
  assert.deepEqual(p.alerts, ["Còn 5 ngày tới hạn đăng ký"]);
  const late = parse(await c.callTool({ name: "get_registration_status", arguments: { asOf: "2026-12-20T00:00:00Z" } }));
  assert.ok(late.programs[0].alerts.includes("Đã quá hạn đăng ký nhưng vẫn mở"));
});

test("admin: export_inquiries_csv escapes cells and writes file safely", async () => {
  const { mkdtemp, readFile } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const path = await import("node:path");
  const c = await connect(true);
  const csv = (await c.callTool({ name: "export_inquiries_csv", arguments: {} })).content[0].text;
  const lines = csv.trimEnd().split("\r\n");
  assert.ok(lines[0].startsWith("\uFEFFNgày đăng ký,Họ tên"));
  assert.equal(lines.length, 3);
  assert.ok(csv.includes(`"'=HYPERLINK(""x""), ""gấp"""`), "formula neutralised and quotes escaped");
  const dir = await mkdtemp(path.join(tmpdir(), "csv-"));
  const file = path.join(dir, "khach.csv");
  const saved = parse(await c.callTool({ name: "export_inquiries_csv", arguments: { status: "new", outputPath: file } }));
  assert.equal(saved.rows, 1);
  assert.match(await readFile(file, "utf8"), /An,0900000000/);
  const again = await c.callTool({ name: "export_inquiries_csv", arguments: { outputPath: file } });
  assert.equal(again.isError, true);
  assert.match(again.content[0].text, /đã tồn tại/);
  const rel = await c.callTool({ name: "export_inquiries_csv", arguments: { outputPath: "khach.csv" } });
  assert.equal(rel.isError, true);
});

test("admin: course detail, testimonial and core value tools", async () => {
  const c = await connect(true);
  let r = parse(await c.callTool({ name: "upsert_course_detail", arguments: { courseSlug: "k1", price: 990000, curriculum: [{ title: "Chương 1", lessons: [{ title: "Bài 1" }] }] } }));
  assert.equal(r.path, "/api/course-details/k1id");
  assert.equal(r.method, "PUT");
  assert.equal(r.body.curriculum[0].lessons[0].title, "Bài 1");
  const badPrice = await c.callTool({ name: "upsert_course_detail", arguments: { courseId: "x", price: 500, originalPrice: 100 } });
  assert.equal(badPrice.isError, true);
  const noCourse = await c.callTool({ name: "upsert_course_detail", arguments: { courseSlug: "nope" } });
  assert.match(noCourse.content[0].text, /Không tìm thấy khóa học/);

  r = parse(await c.callTool({ name: "create_testimonial", arguments: { name: "Lan", story: "Câu chuyện", programSlug: "fansipan" } }));
  assert.equal(r.path, "/api/testimonials");
  assert.equal(r.body.program, "p1");
  r = parse(await c.callTool({ name: "update_testimonial", arguments: { id: "t1", isFeatured: true } }));
  assert.deepEqual(r.body, { isFeatured: true });

  r = parse(await c.callTool({ name: "upsert_core_value", arguments: { title: "Tỉnh thức", colorTag: "#ffcc00" } }));
  assert.equal(r.method, "POST");
  r = parse(await c.callTool({ name: "upsert_core_value", arguments: { id: "cv1", order: 2 } }));
  assert.equal(r.method, "PATCH");
  const missing = await c.callTool({ name: "upsert_core_value", arguments: { title: "X" } });
  assert.equal(missing.isError, true);
  const noConfirm = await c.callTool({ name: "delete_core_value", arguments: { id: "cv1" } });
  assert.equal(noConfirm.isError, true);
  r = parse(await c.callTool({ name: "delete_core_value", arguments: { id: "cv1", confirm: true } }));
  assert.equal(r.data.method, "DELETE");
  r = parse(await c.callTool({ name: "hide_course", arguments: { id: "k1id" } }));
  assert.equal(r.data.path, "/api/courses/k1id");
});

test("draft_social_post builds brief from real data", async () => {
  process.env.SUNSHINE_SITE_URL = "https://sunshinecenter.vn/";
  const c = await connect(false);
  delete process.env.SUNSHINE_SITE_URL;
  const out = parse(await c.callTool({ name: "draft_social_post", arguments: { platform: "instagram", tone: "truyen_cam_hung" } }));
  assert.equal(out.facts.title, "Chinh Phục Fansipan");
  assert.equal(out.facts.seatsLeft, 15);
  assert.match(out.facts.price, /3\.500\.000/);
  assert.equal(out.facts.link, "https://sunshinecenter.vn/programs/fansipan");
  assert.ok(out.brief.hashtags.includes("#LeoNui"));
  assert.equal(out.brief.maxChars, 600);
  const tiktok = parse(await c.callTool({ name: "draft_social_post", arguments: { programSlug: "fansipan", platform: "tiktok" } }));
  assert.match(tiktok.brief.style, /kịch bản video/);
  const missing = await c.callTool({ name: "draft_social_post", arguments: { programSlug: "missing" } });
  assert.equal(missing.isError, true);
  const prompts = (await c.listPrompts()).prompts.map((p) => p.name);
  assert.ok(prompts.includes("soan_bai_fanpage"));
  const msg = await c.getPrompt({ name: "soan_bai_fanpage", arguments: { chuong_trinh: "fansipan", nen_tang: "zalo" } });
  assert.match(msg.messages[0].content.text, /programSlug="fansipan", platform="zalo"/);
});
