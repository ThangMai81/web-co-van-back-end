const { Schema, model } = require("mongoose");

const inquirySchema = new Schema(
  {
    name: { type: String, required: true },
    phone: { type: String, required: true },
    age: { type: Number, required: true },
    concern: {
      type: String,
      required: true,
      enum: [
        "tim_lai_chinh_minh",
        "chua_lanh_ton_thuong",
        "vuot_qua_bat_luc",
        "dinh_huong_muc_tieu",
        "lam_cha_me_tot_hon",
        "su_nghiep_be_tac",
        // Muốn tham gia chuyến đi/chương trình trải nghiệm (vd. nhận thông báo chuyến leo núi tiếp theo)
        "chuyen_di_trai_nghiem",
        "khac",
      ],
    },
    concernDetail: { type: String, trim: true, default: "" },
    // Chương trình khách đang hỏi/đăng ký (slug), để trang "Hành trình của bạn" biết là chuyến nào.
    programSlug: { type: String, trim: true, default: "" },
    coachName: { type: String, trim: true, default: "" },
    email: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    status: {
      type: String,
      enum: ["new", "contacted", "closed"],
      default: "new",
    },
  },
  { timestamps: true },
);

module.exports = model("Inquiry", inquirySchema);
