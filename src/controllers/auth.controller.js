const bcrypt = require("bcryptjs");
const { OAuth2Client } = require("google-auth-library");
const jwt = require("jsonwebtoken");
const User = require("../models/User.model");
const crypto = require("crypto");
const { errorDetail } = require("../utils/errorDetail");

// Giá trị hợp lệ: chuỗi không rỗng và không quá dài.
function isText(value, max) {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max;
}

// Email không phân biệt hoa/thường: bàn phím điện thoại hay tự viết hoa chữ đầu ("An@gmail.com"),
// trước đây đăng ký một kiểu rồi đăng nhập kiểu khác là báo sai mật khẩu. Tài khoản mới lưu chữ thường;
// tìm kiếm khớp không phân biệt hoa/thường để tài khoản cũ (đã lưu chữ hoa) vẫn đăng nhập được.
function normalizeEmail(value) {
  return value.trim().toLowerCase();
}
function findUserByEmail(email) {
  const escaped = normalizeEmail(email).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return User.findOne({ email: { $regex: `^${escaped}$`, $options: "i" } });
}
const { issuedBeforePasswordChange } = require("../utils/tokenFreshness");
const { primaryFrontendUrl } = require("../utils/frontendOrigins");
const {
  sendResetPasswordEmail,
  EmailProviderError,
} = require("../utils/email");

const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

function setAuthCookie(res, token) {
  res.cookie("token", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 ngày — trùng hạn JWT (expiresIn: "7d")
  });
}

async function googleLogin(req, res) {
  const { credential } = req.body;

  if (!credential) {
    return res.status(400).json({ message: "Thiếu credential" });
  }

  try {
    const ticket = await client.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });

    const payload = ticket.getPayload();
    if (!payload || !payload.email) {
      return res.status(401).json({ message: "Token không hợp lệ" });
    }

    let user = await findUserByEmail(payload.email);
    if (!user) {
      user = await User.create({
        email: normalizeEmail(payload.email),
        name: payload.name || "Người dùng Google",
        avatarUrl: payload.picture,
        googleId: payload.sub,
      });
    }

    const accessToken = jwt.sign(
      { userId: user._id, email: user.email },
      process.env.JWT_SECRET,
      { expiresIn: "7d" },
    );

    setAuthCookie(res, accessToken);

    res.json({
      user: {
        id: user._id,
        email: user.email,
        name: user.name,
        avatarUrl: user.avatarUrl,
      },
    });
  } catch (err) {
    res
      .status(401)
      .json({ message: "Xác thực Google thất bại", ...errorDetail(err) });
  }
}

// Thêm hàm mới, export thêm "getMe"
async function getMe(req, res) {
  // req.userId được gắn bởi middleware `protect`
  const user = await User.findById(req.userId);
  if (!user) {
    return res.status(404).json({ message: "Không tìm thấy người dùng" });
  }
  res.json({
    user: {
      id: user._id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
    },
  });
}

// Giống getMe nhưng luôn trả 200: khách chưa đăng nhập nhận { user: null } thay vì lỗi 401,
// để trang web không ghi lỗi vào console ở mỗi lượt truy cập (Lighthouse trừ điểm khi có lỗi console).
async function getSession(req, res) {
  res.set("Cache-Control", "no-store");
  const token = req.cookies?.token;
  if (!token) return res.json({ user: null });

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.json({ user: null });
  }

  const user = await User.findById(decoded.userId);
  if (!user || issuedBeforePasswordChange(decoded, user)) return res.json({ user: null });
  res.json({
    user: {
      id: user._id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
    },
  });
}

async function register(req, res) {
  const { name, email, password } = req.body;

  if (!isText(name, 100) || !isText(email, 254) || !isText(password, 200)) {
    return res.status(400).json({ message: "Thiếu thông tin đăng ký" });
  }
  if (password.length < 6) {
    return res.status(400).json({ message: "Mật khẩu phải có ít nhất 6 ký tự" });
  }
  // Cùng quy tắc với form liên hệ: email sai định dạng thì không thể nhận thư đặt lại mật khẩu.
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return res.status(400).json({ message: "Email không hợp lệ" });
  }

  try {
    const existing = await findUserByEmail(email);
    if (existing) {
      return res.status(409).json({ message: "Email này đã được đăng ký" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await User.create({ name: name.trim(), email: normalizeEmail(email), password: hashedPassword });

    const accessToken = jwt.sign(
      { userId: user._id, email: user.email },
      process.env.JWT_SECRET,
      { expiresIn: "7d" },
    );

    setAuthCookie(res, accessToken);

    res
      .status(201)
      .json({ user: { id: user._id, email: user.email, name: user.name } });
  } catch (err) {
    res.status(400).json({ message: "Không thể đăng ký", ...errorDetail(err) });
  }
}

async function login(req, res) {
  const { email, password } = req.body;

  // Chỉ nhận chuỗi: chặn truyền object kiểu {"$ne": null} vào truy vấn MongoDB.
  if (!isText(email, 254) || !isText(password, 200)) {
    return res.status(400).json({ message: "Thiếu email hoặc mật khẩu" });
  }

  try {
    const user = await findUserByEmail(email);
    if (!user || !user.password) {
      return res
        .status(401)
        .json({ message: "Email hoặc mật khẩu không đúng" });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res
        .status(401)
        .json({ message: "Email hoặc mật khẩu không đúng" });
    }

    const accessToken = jwt.sign(
      { userId: user._id, email: user.email },
      process.env.JWT_SECRET,
      { expiresIn: "7d" },
    );

    setAuthCookie(res, accessToken);

    res.json({
      user: {
        id: user._id,
        email: user.email,
        name: user.name,
        avatarUrl: user.avatarUrl,
      },
    });
  } catch (err) {
    res
      .status(400)
      .json({ message: "Không thể đăng nhập", ...errorDetail(err) });
  }
}

function logout(req, res) {
  res.clearCookie("token", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
  });
  res.json({ message: "Đã đăng xuất" });
}

const RESET_COOLDOWN_MS = 60 * 1000; // 1 phút — đủ ngắn để không làm phiền người dùng thật, đủ dài để chặn gửi trùng

// POST /auth/forgot-password
async function forgotPassword(req, res) {
  const { email } = req.body;

  if (!isText(email, 254)) {
    return res.status(400).json({ message: "Vui lòng nhập email" });
  }

  try {
    const user = await findUserByEmail(email);

    const genericSentResponse = {
      message: "Nếu email tồn tại, chúng tôi đã gửi hướng dẫn đặt lại mật khẩu",
    };

    if (!user) {
      // Không tiết lộ email có tồn tại hay không
      return res.json(genericSentResponse);
    }

    // ===== LỚP 1: chủ động chặn trước, không đợi Resend từ chối =====
    if (
      user.resetPasswordRequestedAt &&
      Date.now() - user.resetPasswordRequestedAt.getTime() < RESET_COOLDOWN_MS
    ) {
      // Không gửi thêm email, nhưng trả đúng câu chung như email không tồn tại: nếu báo 429 riêng
      // thì gửi 2 lần liên tiếp là dò được email nào đã đăng ký. (Trang thành công đã nhắc xem mục Spam.)
      return res.json(genericSentResponse);
    }

    const rawToken = crypto.randomBytes(32).toString("hex");
    const hashedToken = crypto
      .createHash("sha256")
      .update(rawToken)
      .digest("hex");

    user.resetPasswordToken = hashedToken;
    user.resetPasswordExpires = Date.now() + 15 * 60 * 1000;
    user.resetPasswordRequestedAt = new Date();
    await user.save();

    const resetLink = `${primaryFrontendUrl()}/reset-password/${rawToken}`;

    try {
      await sendResetPasswordEmail(user.email, resetLink);
    } catch (emailErr) {
      // Gửi thất bại thật sự -> rollback token để người dùng thử lại sạch sẽ
      user.resetPasswordToken = undefined;
      user.resetPasswordExpires = undefined;
      user.resetPasswordRequestedAt = undefined;
      await user.save();

      // ===== LỚP 2: phân biệt 3 trường hợp, báo đúng người dùng cần làm gì =====
      if (emailErr instanceof EmailProviderError) {
        if (emailErr.isRateLimited) {
          // Resend chủ động từ chối vì giới hạn tần suất -> không phải lỗi mạng
          return res.status(503).json({
            message:
              "Dịch vụ gửi email đang tạm giới hạn số lượt gửi. Vui lòng kiểm tra lại email trước đó (kể cả mục Spam) hoặc thử lại sau vài phút.",
          });
        }
        // Resend từ chối vì lý do khác (vd tên miền gửi chưa xác minh → chỉ gửi được cho chủ tài khoản Resend).
        // Thử lại không giúp được gì → ghi log cho quản trị và chỉ cho người dùng cách được hỗ trợ ngay.
        console.error("[forgotPassword] Resend từ chối gửi email:", emailErr.message);
        return res.status(502).json({
          message:
            "Hiện chưa gửi được email đặt lại mật khẩu. Vui lòng gọi 0935 626 186 để Sunshine Center hỗ trợ lấy lại tài khoản.",
        });
      }

      // Máy chủ không kết nối được tới Resend (timeout…). Không phải lỗi mạng của khách → ghi log, chỉ cách được hỗ trợ.
      console.error("[forgotPassword] Không gửi được email:", emailErr?.message || emailErr);
      return res.status(502).json({
        message:
          "Hiện chưa gửi được email đặt lại mật khẩu. Vui lòng thử lại sau ít phút hoặc gọi 0935 626 186 để Sunshine Center hỗ trợ.",
      });
    }

    res.json(genericSentResponse);
  } catch (err) {
    res.status(500).json({
      message: "Có lỗi xảy ra, vui lòng thử lại sau",
      ...errorDetail(err),
    });
  }
}
// POST /auth/reset-password/:token
async function resetPassword(req, res) {
  const { token } = req.params;
  const { password } = req.body;

  if (!isText(password, 200) || password.length < 6) {
    return res
      .status(400)
      .json({ message: "Mật khẩu phải có ít nhất 6 ký tự" });
  }

  try {
    const hashedToken = crypto.createHash("sha256").update(token).digest("hex");

    const user = await User.findOne({
      resetPasswordToken: hashedToken,
      resetPasswordExpires: { $gt: Date.now() },
    });

    if (!user) {
      return res
        .status(400)
        .json({ message: "Liên kết không hợp lệ hoặc đã hết hạn" });
    }

    user.password = await bcrypt.hash(password, 10);
    // Đăng xuất mọi phiên cũ (lùi 1 giây vì iat của JWT làm tròn xuống theo giây).
    user.passwordChangedAt = new Date(Date.now() - 1000);
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    await user.save();

    res.json({
      message: "Đặt lại mật khẩu thành công, bạn có thể đăng nhập ngay",
    });
  } catch (err) {
    res
      .status(500)
      .json({ message: "Không thể đặt lại mật khẩu", ...errorDetail(err) });
  }
}

module.exports = {
  googleLogin,
  register,
  login,
  logout,
  forgotPassword,
  resetPassword,
  getMe,
  getSession,
};
