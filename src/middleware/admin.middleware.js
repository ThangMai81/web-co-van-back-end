const crypto = require("crypto");

/**
 * Chỉ cho phép thao tác quản trị (thêm/sửa/xoá dữ liệu, xem danh sách khách liên hệ)
 * khi request gửi kèm header `x-admin-key` khớp biến môi trường ADMIN_API_KEY.
 * Chưa đặt ADMIN_API_KEY thì mọi thao tác quản trị đều bị từ chối (đóng mặc định).
 */
function requireAdmin(req, res, next) {
  const expected = process.env.ADMIN_API_KEY;
  const provided = req.get("x-admin-key");

  if (!expected || expected.length < 16) {
    return res.status(403).json({ message: "Thao tác quản trị đang bị khoá" });
  }

  const a = Buffer.from(String(provided || ""));
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ message: "Không có quyền thực hiện thao tác này" });
  }

  next();
}

module.exports = { requireAdmin };
