const { Schema, model } = require("mongoose");

const YOUTUBE_ID = /^[\w-]{11}$/;

// Dán nhầm cả link YouTube vào ô mã video (watch?v=…, youtu.be/…, shorts/…, live/…, embed/…) → tự lấy mã 11 ký tự.
// Chuỗi khác giữ nguyên để validator bên dưới báo lỗi rõ ràng thay vì lưu một mã hỏng (ảnh bìa + trình phát sẽ lỗi).
function toYoutubeId(value) {
  const raw = String(value ?? "").trim();
  if (YOUTUBE_ID.test(raw)) return raw;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
    const host = url.hostname.toLowerCase().replace(/^(?:www\.|m\.|music\.)/, "");
    let id = null;
    if (host === "youtu.be") id = url.pathname.split("/")[1];
    else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      id = url.pathname === "/watch"
        ? url.searchParams.get("v")
        : url.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/]+)/)?.[1];
    }
    return id && YOUTUBE_ID.test(id) ? id : raw;
  } catch {
    return raw;
  }
}

const videoSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    place: { type: String, trim: true }, // vd: "Sơn La · Núi"
    // chỉ lưu ID, không lưu URL đầy đủ (dán link cũng được: setter tự lấy ID)
    youtubeId: {
      type: String,
      required: true,
      trim: true,
      set: toYoutubeId,
      validate: {
        validator: (v) => YOUTUBE_ID.test(v),
        message: "Mã video YouTube không hợp lệ: cần mã 11 ký tự (vd. eIRHQufF83w) hoặc link video YouTube",
      },
    },
    durationLabel: { type: String, trim: true }, // vd: "04:12" — nhập tay, không tự tính
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

module.exports = model("Video", videoSchema);
