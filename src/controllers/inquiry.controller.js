const jwt = require("jsonwebtoken");
const Inquiry = require("../models/Inquiry.model");
const { sendInquiryNotification } = require("../utils/email");
const { errorDetail } = require("../utils/errorDetail");
const { isSlug } = require("../utils/journey");

// Gắn yêu cầu với tài khoản CHỈ khi có cookie đăng nhập hợp lệ — không tin userId do client gửi lên
// (trước đây ai cũng có thể gắn yêu cầu vào tài khoản người khác bằng cách gửi userId tùy ý).
function sessionUserId(req) {
  const token = req.cookies?.token;
  if (!token) return null;
  try {
    return jwt.verify(token, process.env.JWT_SECRET).userId || null;
  } catch {
    return null;
  }
}

async function createInquiry(req, res) {
  const { name, phone, age, concern, concernDetail, email, coachName, programSlug } = req.body;

  if (!name || !phone || !age || !concern || !email) {
    return res.status(400).json({ message: "Vui lòng điền đầy đủ thông tin" });
  }

  // Chặn dữ liệu sai kiểu hoặc quá dài (spam, chèn object vào truy vấn).
  const tooLong = (v, max) => v != null && v !== "" && (typeof v !== "string" || v.length > max);
  if (
    tooLong(name, 120) ||
    tooLong(phone, 30) ||
    tooLong(email, 254) ||
    tooLong(concern, 120) ||
    tooLong(concernDetail, 2000) ||
    tooLong(coachName, 120) ||
    (typeof age !== "number" && typeof age !== "string") ||
    String(age).length > 4
  ) {
    return res.status(400).json({ message: "Thông tin gửi lên không hợp lệ" });
  }

  // Định dạng — khớp kiểm tra trên form (front-end), để gọi API trực tiếp cũng không lọt dữ liệu rác.
  if (!name.trim()) {
    return res.status(400).json({ message: "Vui lòng nhập họ và tên" });
  }
  // Số điện thoại: chỉ ký tự cho phép VÀ có 8–15 chữ số (chặn chuỗi toàn dấu như "--------").
  const phoneDigits = phone.replace(/\D/g, "").length;
  if (!/^[0-9+()\s.\-]{8,30}$/.test(phone) || phoneDigits < 8 || phoneDigits > 15) {
    return res.status(400).json({ message: "Số điện thoại không hợp lệ" });
  }
  const ageNumber = Number(age);
  if (!Number.isInteger(ageNumber) || ageNumber < 1 || ageNumber > 120) {
    return res.status(400).json({ message: "Tuổi không hợp lệ" });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ message: "Email không hợp lệ" });
  }

  try {
    const inquiry = await Inquiry.create({
      name,
      phone,
      age: ageNumber,
      concern,
      concernDetail: concernDetail || "",
      coachName: coachName || "",
      // Sai dạng thì bỏ qua, không chặn khách gửi yêu cầu.
      programSlug: isSlug(programSlug) ? programSlug : "",
      email,
      userId: sessionUserId(req),
    });
    res.status(201).json({ success: true, data: inquiry });
    // Báo cho trung tâm qua email (nếu đã cấu hình). Chạy sau khi đã trả lời khách; lỗi gửi chỉ ghi log.
    sendInquiryNotification(inquiry).catch((err) => {
      console.error("Không gửi được email báo khách liên hệ:", err.message);
    });
  } catch (err) {
    res
      .status(400)
      .json({ message: "Không thể gửi lời quan tâm", ...errorDetail(err) });
  }
}
async function getInquiries(_req, res) {
  const inquiries = await Inquiry.find().sort({ createdAt: -1 });
  res.json({ success: true, count: inquiries.length, data: inquiries });
}

module.exports = { createInquiry, getInquiries };
