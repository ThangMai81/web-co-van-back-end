const { Schema, model } = require("mongoose");

/**
 * Người đã tham gia một chương trình, do trung tâm xác nhận (không suy ra từ phiếu đăng ký: gửi phiếu chưa chắc đã đi).
 * Lưu theo email vì người đi có thể chưa có tài khoản; có tài khoản thì gắn thêm userId.
 */
const tripMemberSchema = new Schema(
  {
    programSlug: { type: String, required: true, lowercase: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
  },
  { timestamps: true },
);

tripMemberSchema.index({ email: 1, programSlug: 1 }, { unique: true });

module.exports = model("TripMember", tripMemberSchema);
