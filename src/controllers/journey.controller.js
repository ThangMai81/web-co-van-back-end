const Inquiry = require("../models/Inquiry.model");
const Program = require("../models/Program.model");
const TripMember = require("../models/TripMember.model");
const User = require("../models/User.model");
const YearWish = require("../models/YearWish.model");
const { buildJourney, isSlug } = require("../utils/journey");

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_CHOICES = 10;
const MAX_EMAILS = 200;

function parseYear(value) {
  const year = Number(value);
  return Number.isInteger(year) && year >= 2024 && year <= 2100 ? year : null;
}

// GET /api/journeys/me?wishYear=2027 — chỉ trả dữ liệu của chính người đang đăng nhập.
async function getMyJourney(req, res) {
  res.set("Cache-Control", "no-store");
  const user = await User.findById(req.userId).select("email googleId").lean();
  if (!user) return res.status(404).json({ message: "Không tìm thấy người dùng" });
  // Đăng ký bằng mật khẩu không xác minh email, nên chỉ tài khoản Google mới được tự nhận chuyến theo email.
  // Tài khoản mật khẩu nhận chuyến khi trung tâm thêm (addTripMembers gắn userId).
  const mine = [{ userId: user._id }];
  if (user.googleId) mine.push({ userId: null, email: user.email.toLowerCase() });
  const wishYear = parseYear(req.query.wishYear);
  const [programs, members, inquiries, wish] = await Promise.all([
    Program.find({ isActive: { $ne: false } }).select("slug title schedule category dateStart").lean(),
    TripMember.find({ $or: mine }).select("programSlug").lean(),
    Inquiry.find({ userId: user._id, concern: "chuyen_di_trai_nghiem" }).select("programSlug concernDetail").lean(),
    wishYear ? YearWish.findOne({ userId: user._id, year: wishYear }).select("choices").lean() : null,
  ]);
  res.json({ success: true, data: { trips: buildJourney({ programs, members, inquiries }), wishes: wish?.choices ?? [] } });
}

// PUT /api/journeys/wish { year, choices } — ghi đè lựa chọn của năm đó; mảng rỗng là bỏ hết.
async function saveWish(req, res) {
  const year = parseYear(req.body?.year);
  const choices = req.body?.choices;
  if (!year || !Array.isArray(choices) || choices.length > MAX_CHOICES || !choices.every(isSlug)) {
    return res.status(400).json({ message: "Lựa chọn không hợp lệ" });
  }
  const unique = [...new Set(choices)];
  await YearWish.updateOne({ userId: req.userId, year }, { $set: { choices: unique } }, { upsert: true, runValidators: true });
  res.json({ success: true, data: { choices: unique } });
}

function readMembers(body) {
  const { programSlug, emails } = body ?? {};
  if (!isSlug(programSlug) || !Array.isArray(emails) || emails.length === 0 || emails.length > MAX_EMAILS) return null;
  if (!emails.every((email) => typeof email === "string" && email.length <= 254 && EMAIL.test(email.trim()))) return null;
  return { programSlug, emails: [...new Set(emails.map((email) => email.trim().toLowerCase()))] };
}

// POST /api/journeys/members { programSlug, emails } (quản trị) — gọi lại nhiều lần cũng không tạo bản trùng.
async function addTripMembers(req, res) {
  const input = readMembers(req.body);
  if (!input) return res.status(400).json({ message: "Cần programSlug và danh sách email hợp lệ" });
  if (!(await Program.exists({ slug: input.programSlug }))) {
    return res.status(404).json({ message: "Không tìm thấy chương trình" });
  }
  // Tài khoản cũ có thể lưu email chữ hoa nên so không phân biệt hoa/thường.
  const users = await User.find({ email: { $in: input.emails } }).collation({ locale: "en", strength: 2 }).select("email").lean();
  const userIds = new Map(users.map((user) => [user.email.toLowerCase(), user._id]));
  await TripMember.bulkWrite(
    input.emails.map((email) => ({
      updateOne: {
        filter: { email, programSlug: input.programSlug },
        update: userIds.has(email) ? { $set: { userId: userIds.get(email) } } : { $setOnInsert: { userId: null } },
        upsert: true,
      },
    })),
  );
  res.json({
    success: true,
    data: { saved: input.emails.length, withoutAccount: input.emails.filter((email) => !userIds.has(email)) },
  });
}

// DELETE /api/journeys/members { programSlug, emails } (quản trị) — sửa khi thêm nhầm người.
async function removeTripMembers(req, res) {
  const input = readMembers(req.body);
  if (!input) return res.status(400).json({ message: "Cần programSlug và danh sách email hợp lệ" });
  const result = await TripMember.deleteMany({ programSlug: input.programSlug, email: { $in: input.emails } });
  res.json({ success: true, data: { removed: result.deletedCount } });
}

module.exports = { getMyJourney, saveWish, addTripMembers, removeTripMembers };
