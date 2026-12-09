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

// Thêm/sửa/xoá chỉ dành cho quản trị (header x-admin-key); kiểm tra quyền trước khi nhận file ảnh
router.post("/", requireAdmin, upload.single("image"), createTestimonial);
router.put("/:id", requireAdmin, upload.single("image"), updateTestimonial);
router.delete("/:id", requireAdmin, deleteTestimonial);

module.exports = router;
