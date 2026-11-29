const crypto = require("crypto");
const jwt = require("jsonwebtoken");

// Bảo vệ các route quản trị (tạo/sửa/xoá nội dung, xem danh sách khách đăng ký).
// Chấp nhận một trong hai cách:
//   1. Khoá quản trị: header `Authorization: Bearer <ADMIN_API_KEY>` hoặc `X-Admin-Key: <ADMIN_API_KEY>`
//      — dùng cho MCP server, script nội bộ.
//   2. Người dùng đã đăng nhập (cookie `token`) có email nằm trong ADMIN_EMAILS (phân tách bằng dấu phẩy).
// Nếu chưa cấu hình cả hai biến môi trường, mọi request quản trị đều bị từ chối (an toàn mặc định).

function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

function adminEmails() {
  return (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

function presentedKey(req) {
  const auth = req.get("authorization") || "";
  if (auth.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  return req.get("x-admin-key") || "";
}

function requireAdmin(req, res, next) {
  const apiKey = process.env.ADMIN_API_KEY || "";
  const emails = adminEmails();

  if (!apiKey && emails.length === 0) {
    return res.status(503).json({ message: "Chưa cấu hình quyền quản trị (ADMIN_API_KEY / ADMIN_EMAILS)" });
  }

  const key = presentedKey(req);
  if (apiKey && key && safeEqual(key, apiKey)) {
    req.isAdmin = true;
    req.adminVia = "api-key";
    return next();
  }

  const token = req.cookies?.token;
  if (token && emails.length > 0) {
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      if (decoded.email && emails.includes(String(decoded.email).toLowerCase())) {
        req.userId = decoded.userId;
        req.isAdmin = true;
        req.adminVia = "session";
        return next();
      }
      return res.status(403).json({ message: "Tài khoản không có quyền quản trị" });
    } catch {
      return res.status(401).json({ message: "Token không hợp lệ hoặc đã hết hạn" });
    }
  }

  return res.status(401).json({ message: "Cần quyền quản trị" });
}

module.exports = { requireAdmin };
