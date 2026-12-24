const { Router } = require("express");
const { getMyJourney, saveWish, addTripMembers, removeTripMembers } = require("../controllers/journey.controller");
const { protect } = require("../middleware/auth.middleware");
const { requireAdmin } = require("../middleware/admin.middleware");
const { createRateLimit } = require("../middleware/rateLimit.middleware");

const wishLimit = createRateLimit({
  windowMs: 10 * 60 * 1000,
  max: 40,
  message: "Bạn đổi lựa chọn hơi nhanh. Vui lòng thử lại sau ít phút.",
});
const router = Router();

router.get("/me", protect, getMyJourney);
router.put("/wish", wishLimit, protect, saveWish);
router.post("/members", requireAdmin, addTripMembers);
router.delete("/members", requireAdmin, removeTripMembers);

module.exports = router;
