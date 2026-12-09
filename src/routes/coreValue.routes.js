const { Router } = require("express");
const {
  createCoreValue,
  getCoreValues,
  updateCoreValue,
  deleteCoreValue,
} = require("../controllers/coreValue.controller");

const { requireAdmin } = require("../middleware/admin.middleware");
const router = Router();

router.post("/", requireAdmin, createCoreValue);
router.get("/", getCoreValues);
router.patch("/:id", requireAdmin, updateCoreValue);
router.delete("/:id", requireAdmin, deleteCoreValue);

module.exports = router;
