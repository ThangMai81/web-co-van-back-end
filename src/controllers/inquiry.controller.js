const Inquiry = require("../models/Inquiry.model");

async function createInquiry(req, res) {
  const { name, phone, age, concern, concernDetail, email, userId, coachName } = req.body;

  if (!name || !phone || !age || !concern || !email) {
    return res.status(400).json({ message: "Vui lòng điền đầy đủ thông tin" });
  }

  try {
    const inquiry = await Inquiry.create({
      name,
      phone,
      age,
      concern,
      concernDetail: concernDetail || "",
      coachName: coachName || "",
      email,
      userId: userId || null,
    });
    res.status(201).json({ success: true, data: inquiry });
  } catch (err) {
    res
      .status(400)
      .json({ message: "Không thể gửi lời quan tâm", error: err.message });
  }
}
async function getInquiries(_req, res) {
  const inquiries = await Inquiry.find().sort({ createdAt: -1 });
  res.json({ success: true, count: inquiries.length, data: inquiries });
}

const STATUSES = ["new", "contacted", "closed"];

// PATCH /api/inquiries/:id/status  { status: "new" | "contacted" | "closed" }
async function updateInquiryStatus(req, res) {
  const { status } = req.body || {};
  if (!STATUSES.includes(status)) {
    return res.status(400).json({ message: `Trạng thái phải là một trong: ${STATUSES.join(", ")}` });
  }
  try {
    const inquiry = await Inquiry.findByIdAndUpdate(
      req.params.id,
      { status },
      { new: true, runValidators: true },
    );
    if (!inquiry) return res.status(404).json({ message: "Không tìm thấy đăng ký tư vấn" });
    res.json({ success: true, data: inquiry });
  } catch (err) {
    res.status(400).json({ message: "Không thể cập nhật trạng thái", error: err.message });
  }
}

module.exports = { createInquiry, getInquiries, updateInquiryStatus };
