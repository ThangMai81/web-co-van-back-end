// Chạy: npm test  (không cần MongoDB — các request bị chặn trước khi chạm database,
// route cập nhật trạng thái dùng model giả).
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const cookieParser = require("cookie-parser");
const jwt = require("jsonwebtoken");

process.env.ADMIN_API_KEY = "test-admin-key";
process.env.ADMIN_EMAILS = "admin@sunshine.vn";
process.env.JWT_SECRET = "test-secret";

// Model giả cho Inquiry
const Inquiry = require("../src/models/Inquiry.model");
Inquiry.findByIdAndUpdate = async (id, update) => (id === "missing" ? null : { _id: id, ...update });

let server, base;
before(async () => {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/programs", require("../src/routes/program.routes"));
  app.use("/api/videos", require("../src/routes/video.routes"));
  app.use("/api/inquiries", require("../src/routes/inquiry.routes"));
  app.use("/api/testimonials", require("../src/routes/testimonial.routes"));
  app.use("/api/core-values", require("../src/routes/coreValue.routes"));
  app.use("/api/courses", require("../src/routes/course.routes"));
  app.use("/api/course-details", require("../src/routes/courseDetail.routes"));
  await new Promise((r) => (server = app.listen(0, "127.0.0.1", r)));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const call = (method, path, { headers = {}, body } = {}) =>
  fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });

test("admin routes reject requests without credentials", async () => {
  const cases = [
    ["GET", "/api/inquiries"],
    ["PATCH", "/api/inquiries/abc/status"],
    ["POST", "/api/programs"],
    ["PATCH", "/api/programs/abc"],
    ["DELETE", "/api/programs/abc"],
    ["POST", "/api/videos"],
    ["PUT", "/api/videos/abc"],
    ["DELETE", "/api/videos/abc"],
    ["POST", "/api/testimonials"],
    ["DELETE", "/api/testimonials/abc"],
    ["POST", "/api/core-values"],
    ["POST", "/api/courses"],
    ["PUT", "/api/courses/abc"],
    ["PUT", "/api/course-details/abc"],
  ];
  for (const [m, p] of cases) {
    const res = await call(m, p, m === "GET" ? {} : { body: {} });
    assert.equal(res.status, 401, `${m} ${p}`);
  }
});

test("wrong key is rejected, right key passes", async () => {
  let res = await call("PATCH", "/api/inquiries/abc/status", { headers: { Authorization: "Bearer nope" }, body: { status: "contacted" } });
  assert.equal(res.status, 401);
  res = await call("PATCH", "/api/inquiries/abc/status", { headers: { Authorization: "Bearer test-admin-key" }, body: { status: "contacted" } });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).data.status, "contacted");
  res = await call("PATCH", "/api/inquiries/abc/status", { headers: { "X-Admin-Key": "test-admin-key" }, body: { status: "closed" } });
  assert.equal(res.status, 200);
});

test("status endpoint validates input and 404s", async () => {
  const h = { Authorization: "Bearer test-admin-key" };
  let res = await call("PATCH", "/api/inquiries/abc/status", { headers: h, body: { status: "bogus" } });
  assert.equal(res.status, 400);
  res = await call("PATCH", "/api/inquiries/missing/status", { headers: h, body: { status: "closed" } });
  assert.equal(res.status, 404);
});

test("session cookie: admin email allowed, other email forbidden", async () => {
  const tok = (email) => jwt.sign({ userId: "u1", email }, "test-secret");
  let res = await call("PATCH", "/api/inquiries/abc/status", { headers: { Cookie: `token=${tok("Admin@Sunshine.vn")}` }, body: { status: "new" } });
  assert.equal(res.status, 200);
  res = await call("PATCH", "/api/inquiries/abc/status", { headers: { Cookie: `token=${tok("guest@x.vn")}` }, body: { status: "new" } });
  assert.equal(res.status, 403);
  res = await call("PATCH", "/api/inquiries/abc/status", { headers: { Cookie: "token=garbage" }, body: { status: "new" } });
  assert.equal(res.status, 401);
});

test("unconfigured server denies everything with 503", async () => {
  const { requireAdmin } = require("../src/middleware/admin.middleware");
  const saved = [process.env.ADMIN_API_KEY, process.env.ADMIN_EMAILS];
  process.env.ADMIN_API_KEY = "";
  process.env.ADMIN_EMAILS = "";
  let status;
  const res = { status(s) { status = s; return this; }, json() { return this; } };
  requireAdmin({ get: () => "", cookies: {} }, res, () => assert.fail("should not pass"));
  assert.equal(status, 503);
  [process.env.ADMIN_API_KEY, process.env.ADMIN_EMAILS] = saved;
});
