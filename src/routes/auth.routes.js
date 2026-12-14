const { Router } = require("express");
const {
  googleLogin,
  register,
  login,
  logout,
  forgotPassword,
  resetPassword,
  getMe,
  getSession,
} = require("../controllers/auth.controller");
const { protect } = require("../middleware/auth.middleware");

const { createRateLimit } = require("../middleware/rateLimit.middleware");

// Chặn dò mật khẩu / spam: mỗi IP tối đa 20 lần / 15 phút cho đăng nhập (cả Google), đăng ký, quên & đặt lại mật khẩu.
const authLimit = createRateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: "Bạn thử quá nhiều lần. Vui lòng đợi khoảng 15 phút rồi thử lại.",
});
const router = Router();

router.post("/google", authLimit, googleLogin);
router.post("/register", authLimit, register);
router.post("/login", authLimit, login);
router.post("/logout", logout);
router.post("/forgot-password", authLimit, forgotPassword);
router.post("/reset-password/:token", authLimit, resetPassword);
router.get("/me", protect, getMe);
// Trạng thái đăng nhập cho front-end: luôn 200, { user: null } khi chưa đăng nhập.
router.get("/session", getSession);
module.exports = router;
