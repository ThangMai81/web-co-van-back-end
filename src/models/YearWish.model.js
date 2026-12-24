const { Schema, model } = require("mongoose");

/** "Lời hẹn năm mới": những chuyến người dùng muốn đi trong năm. Chỉ lưu lựa chọn, không tự gửi email hay tin nhắn. */
const yearWishSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    year: { type: Number, required: true },
    choices: { type: [String], default: [] },
  },
  { timestamps: true },
);

yearWishSchema.index({ userId: 1, year: 1 }, { unique: true });

module.exports = model("YearWish", yearWishSchema);
