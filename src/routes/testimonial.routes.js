const { Router } = require("express");
const {
  getTestimonials,
  getFeaturedTestimonials,
  getTestimonialById,
  createTestimonial,
  updateTestimonial,
  deleteTestimonial,
} = require("../controllers/testimonial.controller");
const upload = require("../middleware/upload.middleware");
const { requireAdmin } = require("../middleware/admin.middleware");

const router = Router();

router.get("/", getTestimonials);
router.get("/featured", getFeaturedTestimonials);
router.get("/:id", getTestimonialById);

// Các route ghi yêu cầu quyền quản trị (requireAdmin chạy trước multer để không lưu file rác)
router.post("/", requireAdmin, upload.single("image"), createTestimonial);
router.put("/:id", requireAdmin, upload.single("image"), updateTestimonial);
router.delete("/:id", requireAdmin, deleteTestimonial);

module.exports = router;
