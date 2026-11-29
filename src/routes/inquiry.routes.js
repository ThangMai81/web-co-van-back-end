const { Router } = require("express");
const {
  createInquiry,
  getInquiries,
  updateInquiryStatus,
} = require("../controllers/inquiry.controller");
const { requireAdmin } = require("../middleware/admin.middleware");

const router = Router();

router.post("/", createInquiry);
router.get("/", requireAdmin, getInquiries);
router.patch("/:id/status", requireAdmin, updateInquiryStatus);

module.exports = router;
