// Header bảo mật cơ bản cho API (thay cho helmet, không cần thêm thư viện).
// Không đặt Cross-Origin-Resource-Policy vì front-end (khác tên miền) vẫn cần tải ảnh trong /uploads.
function securityHeaders(_req, res, next) {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Strict-Transport-Security": "max-age=31536000",
  });
  next();
}

module.exports = { securityHeaders };
