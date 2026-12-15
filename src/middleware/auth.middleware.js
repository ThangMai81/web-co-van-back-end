const jwt = require("jsonwebtoken");
const User = require("../models/User.model");
const { issuedBeforePasswordChange } = require("../utils/tokenFreshness");

async function protect(req, res, next) {
  const token = req.cookies?.token;

  if (!token) {
    return res.status(401).json({ message: "Bạn cần đăng nhập" });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (err) {
    return res
      .status(401)
      .json({ message: "Token không hợp lệ hoặc đã hết hạn" });
  }

  try {
    // Phiên cấp trước lần đặt lại mật khẩu gần nhất (hoặc tài khoản đã bị xoá) thì không còn hợp lệ.
    const user = await User.findById(decoded.userId).select("passwordChangedAt").lean();
    if (!user || issuedBeforePasswordChange(decoded, user)) {
      return res
        .status(401)
        .json({ message: "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại" });
    }
  } catch (err) {
    return next(err);
  }

  req.userId = decoded.userId;
  next();
}

module.exports = { protect };
