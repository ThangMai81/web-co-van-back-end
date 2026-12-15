// Trả lỗi dạng JSON thay cho trang HTML mặc định của Express: front-end đọc được `message` để báo khách,
// và không lộ đường dẫn/stack trace của server (bản local từng in cả stack khi gửi JSON hỏng).

function notFound(req, res) {
  res.status(404).json({ message: "Không tìm thấy đường dẫn API" });
}

// eslint-disable-next-line no-unused-vars -- Express nhận diện middleware lỗi nhờ đủ 4 tham số.
function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ message: "Dữ liệu gửi lên không đúng định dạng JSON" });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ message: "Dữ liệu gửi lên quá lớn" });
  }
  if (err.message === "Not allowed by CORS") {
    return res.status(403).json({ message: "Nguồn truy cập không được phép" });
  }
  const status = Number(err.status || err.statusCode) || 500;
  // Express 5 báo "Failed to decode param '%E0%A4%A'" (tiếng Anh, lặp lại chuỗi khách gõ) khi đường dẫn có ký tự % hỏng.
  if (status === 400 && /^Failed to decode param/.test(err.message || "")) {
    return res.status(400).json({ message: "Đường dẫn không hợp lệ" });
  }
  if (status >= 500) console.error("[error]", req.method, req.originalUrl, err);
  res.status(status).json({ message: status >= 500 ? "Máy chủ đang gặp lỗi, vui lòng thử lại sau" : err.message || "Yêu cầu không hợp lệ" });
}

module.exports = { notFound, errorHandler };
