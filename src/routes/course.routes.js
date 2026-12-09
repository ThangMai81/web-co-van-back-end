const { Router } = require("express");
const {
  getCourses,
  getCourseBySlug,
  createCourse,
  updateCourse,
  deleteCourse,
} = require("../controllers/course.controller");
const { addReview } = require("../controllers/review.controller");
const { protect } = require("../middleware/auth.middleware");

const { requireAdmin } = require("../middleware/admin.middleware");
const router = Router();

router.get("/", getCourses);
router.get("/:slug", getCourseBySlug);

router.post("/", requireAdmin, createCourse);
router.put("/:id", requireAdmin, updateCourse);
router.delete("/:id", requireAdmin, deleteCourse);

router.post("/:id/reviews", protect, addReview);

module.exports = router;
