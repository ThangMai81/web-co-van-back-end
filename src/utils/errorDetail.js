/**
 * Chi tiết lỗi kỹ thuật (thông báo của MongoDB, JWT, Google...) chỉ trả về khi chạy dev.
 * Trên production chỉ ghi log phía server, khách chỉ thấy câu `message` tiếng Việt.
 * Dùng: res.status(400).json({ message: "...", ...errorDetail(err) })
 */
function errorDetail(err) {
  if (process.env.NODE_ENV === "production") {
    console.error(err);
    return {};
  }
  return { error: err && err.message };
}

module.exports = { errorDetail };
