const { Schema, model } = require("mongoose");

const userSchema = new Schema(
  {
    email: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    avatarUrl: { type: String },
    googleId: { type: String },
    password: { type: String },
    resetPasswordToken: { type: String },
    resetPasswordExpires: { type: Date },
    resetPasswordRequestedAt: { type: Date },
    // Thời điểm đổi mật khẩu gần nhất: token phát hành trước mốc này bị từ chối (xem utils/tokenFreshness).
    passwordChangedAt: { type: Date },
  },
  { timestamps: true },
);

module.exports = model("User", userSchema);
