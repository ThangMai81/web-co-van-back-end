const { Router } = require("express");
const {
  upsertCourseDetail,
} = require("../controllers/courseDetail.controller");
const { createUploader } = require("../middleware/upload.middleware");

const uploadThumbnail = createUploader("courses");
const { requireAdmin } = require("../middleware/admin.middleware");
const router = Router();

router.put(
  "/:courseId",
  requireAdmin,
  uploadThumbnail.single("thumbnail"),
  upsertCourseDetail,
);

module.exports = router;
