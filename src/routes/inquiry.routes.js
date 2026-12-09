const { Router } = require("express");
const {
  createInquiry,
  getInquiries,
} = require("../controllers/inquiry.controller");

const { requireAdmin } = require("../middleware/admin.middleware");
const { createRateLimit } = require("../middleware/rateLimit.middleware");

// Mỗi IP gửi tối đa 8 yêu cầu liên hệ / 10 phút để chặn spam.
const inquiryLimit = createRateLimit({
  windowMs: 10 * 60 * 1000,
  max: 8,
  message: "Bạn đã gửi khá nhiều yêu cầu. Vui lòng thử lại sau ít phút hoặc gọi 0935 626 186.",
});
const router = Router();

router.post("/", inquiryLimit, createInquiry);
router.get("/", requireAdmin, getInquiries);

module.exports = router;
