const { Router } = require("express");
const {
  getVideos,
  createVideo,
  updateVideo,
  deleteVideo,
} = require("../controllers/video.controller");

const { requireAdmin } = require("../middleware/admin.middleware");
const router = Router();

router.get("/", getVideos);
router.post("/", requireAdmin, createVideo);
router.put("/:id", requireAdmin, updateVideo);
router.delete("/:id", requireAdmin, deleteVideo);

module.exports = router;
