const { Resend } = require("resend");

let resendClient;

// Báo ngay trong log khởi động (Render → Logs) khi thiếu cấu hình, thay vì đợi khách bấm "Quên mật khẩu" mới lộ lỗi.
if (!process.env.RESEND_API_KEY && process.env.NODE_ENV !== "test") {
  console.warn("[email] Thiếu RESEND_API_KEY: chưa gửi được email đặt lại mật khẩu và email báo khách liên hệ.");
}

function getResendClient() {
  // Thiếu khóa thì Resend ném lỗi chung "Missing API key" → báo rõ là lỗi CẤU HÌNH để ghi log đúng chỗ.
  if (!process.env.RESEND_API_KEY) {
    throw new EmailProviderError("RESEND_API_KEY chưa được cấu hình trên máy chủ");
  }
  if (!resendClient) {
    resendClient = new Resend(process.env.RESEND_API_KEY);
  }
  return resendClient;
}

// Lỗi do NHÀ CUNG CẤP (Resend) chủ động từ chối gửi — khác với lỗi mạng/kết nối thật sự
class EmailProviderError extends Error {
  constructor(message, { isRateLimited = false, raw } = {}) {
    super(message);
    this.name = "EmailProviderError";
    this.isRateLimited = isRateLimited;
    this.raw = raw;
  }
}

// Địa chỉ gửi: onboarding@resend.dev là tên miền thử của Resend, CHỈ gửi được tới email chủ tài khoản Resend
// (khách khác bị từ chối → "Quên mật khẩu" không tới tay họ). Khi đã xác minh tên miền riêng trên Resend,
// đặt EMAIL_FROM trên Render, vd: "Sunshine Center <no-reply@ten-mien-cua-ban.vn>".
const DEFAULT_FROM = "Sunshine Center <onboarding@resend.dev>";
// Hộp thư miễn phí (gmail, yahoo, outlook…) không xác minh được trên Resend → gửi "từ" địa chỉ đó sẽ bị từ chối.
// Nếu EMAIL_FROM là hộp thư kiểu này: vẫn gửi bằng địa chỉ thử của Resend, còn địa chỉ đó thành Reply-To
// (khách bấm Trả lời là tới hộp thư của trung tâm). Khi có tên miền riêng đã xác minh thì dùng thẳng.
const FREE_MAIL = /@(gmail|googlemail|yahoo|ymail|outlook|hotmail|live|icloud|me)\.[a-z.]+>?$/i;

function emailFrom() {
  const configured = process.env.EMAIL_FROM?.trim();
  if (!configured || FREE_MAIL.test(configured)) return DEFAULT_FROM;
  return configured;
}

function centerReplyTo() {
  const configured = process.env.EMAIL_FROM?.trim();
  if (!configured || !FREE_MAIL.test(configured)) return undefined;
  const match = configured.match(/<([^>]+)>/);
  return (match ? match[1] : configured).trim();
}

async function sendResetPasswordEmail(toEmail, resetLink) {
  const resend = getResendClient();

  const { data, error } = await resend.emails.send({
    from: emailFrom(),
    to: toEmail,
    ...(centerReplyTo() ? { replyTo: centerReplyTo() } : {}),
    subject: "Đặt lại mật khẩu - Sunshine Center",
    text: `Bạn vừa yêu cầu đặt lại mật khẩu cho tài khoản Sunshine Center.\n\nBấm vào liên kết sau để đặt mật khẩu mới (hiệu lực 15 phút):\n${resetLink}\n\nNếu bạn không yêu cầu điều này, hãy bỏ qua email này.`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; color: #333;">
        <p>Xin chào,</p>
        <p>Bạn vừa yêu cầu đặt lại mật khẩu cho tài khoản Sunshine Center.</p>
        <p>Bấm nút dưới đây để đặt mật khẩu mới (hiệu lực 15 phút):</p>
        <p style="margin: 24px 0;">
          <a href="${resetLink}" style="display: inline-block; background: #fece01; color: #142850; font-weight: bold; text-decoration: none; padding: 12px 24px; border-radius: 999px;">Đặt lại mật khẩu</a>
        </p>
        <p style="font-size: 13px; color: #666;">Nếu nút không bấm được, hãy sao chép liên kết này vào trình duyệt:<br><a href="${resetLink}" style="color: #142850; word-break: break-all;">${resetLink}</a></p>
        <p>Nếu bạn không yêu cầu điều này, hãy bỏ qua email này — mật khẩu của bạn vẫn an toàn.</p>
        <p>— Sunshine Center</p>
      </div>
    `,
  });

  // ĐÂY LÀ CHỖ SỬA QUAN TRỌNG NHẤT: Resend KHÔNG throw exception khi bị từ chối,
  // nó trả về field "error" trong kết quả — code cũ bỏ sót điều này nên luôn tưởng gửi thành công.
  if (error) {
    const isRateLimited =
      error.name === "rate_limit_exceeded" || error.statusCode === 429;
    throw new EmailProviderError(
      error.message || "Nhà cung cấp email từ chối gửi",
      {
        isRateLimited,
        raw: error,
      },
    );
  }

  return data;
}

// ---- Báo cho trung tâm khi có khách gửi form liên hệ / đặt lịch ----
// Chỉ gửi khi đặt biến môi trường INQUIRY_NOTIFY_EMAIL (và RESEND_API_KEY). Lưu ý: với địa chỉ gửi
// onboarding@resend.dev, Resend chỉ cho gửi tới email của chính chủ tài khoản Resend.
const CONCERN_LABELS = {
  tim_lai_chinh_minh: "Tìm lại chính mình",
  chua_lanh_ton_thuong: "Chữa lành tổn thương",
  vuot_qua_bat_luc: "Vượt qua cảm giác bất lực",
  dinh_huong_muc_tieu: "Định hướng mục tiêu",
  lam_cha_me_tot_hon: "Làm cha mẹ tốt hơn",
  su_nghiep_be_tac: "Sự nghiệp bế tắc",
  chuyen_di_trai_nghiem: "Tham gia chuyến đi, trải nghiệm",
  khac: "Điều khác",
};

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Tách riêng phần dựng nội dung để kiểm tra được mà không cần gửi email thật.
// Số điện thoại / email bấm được ngay trên điện thoại (gọi lại khách nhanh hơn).
function contactCell(label, value) {
  const text = escapeHtml(value);
  if (label === "Số điện thoại") {
    const digits = String(value).replace(/[^\d+]/g, "");
    if (!digits) return text;
    const call = `<a href="tel:${escapeHtml(digits)}" style="color: #142850; font-weight: bold;">${text}</a>`;
    // Số di động Việt Nam (0xxxxxxxxx hoặc +84xxxxxxxxx) → thêm link mở chat Zalo để nhắn khách trước khi gọi.
    const local = digits.replace(/^\+?84(?=\d{9}$)/, "0");
    return /^0\d{9}$/.test(local)
      ? `${call} &nbsp;·&nbsp; <a href="https://zalo.me/${local}" style="color: #0068ff;">Nhắn Zalo</a>`
      : call;
  }
  if (label === "Email" && /^[^\s@<>"]+@[^\s@<>"]+$/.test(String(value))) {
    return `<a href="mailto:${text}" style="color: #142850;">${text}</a>`;
  }
  return text;
}

function buildInquiryEmail(inquiry) {
  const rows = [
    ["Họ tên", inquiry.name],
    ["Số điện thoại", inquiry.phone],
    ["Email", inquiry.email],
    ["Tuổi", inquiry.age],
    ["Quan tâm", CONCERN_LABELS[inquiry.concern] || inquiry.concern],
    ["Đặt lịch với coach", inquiry.coachName],
    ["Chi tiết", inquiry.concernDetail],
  ].filter(([, value]) => value !== undefined && value !== null && String(value).trim() !== "");

  const subjectName = String(inquiry.name || "").replace(/[\r\n]+/g, " ").slice(0, 60);
  // Form gửi kèm "Hỏi về: <chương trình/khóa học>" ở dòng đầu phần chi tiết khi khách đến từ trang đó.
  const askAbout = /^Hỏi về: (.+)$/m.exec(String(inquiry.concernDetail || ""))?.[1]?.replace(/[\r\n]+/g, " ").slice(0, 80);
  // Hộp thoại đăng ký chuyến đi (trang chủ) gửi "Đăng ký đồng hành: <tên chuyến>" ở dòng đầu.
  const tripSignup = /^Đăng ký đồng hành: (.+)$/m.exec(String(inquiry.concernDetail || ""))?.[1]?.replace(/[\r\n]+/g, " ").slice(0, 80);
  const subject = inquiry.coachName
    ? `Yêu cầu đặt lịch coaching mới — ${subjectName}`
    : tripSignup
      ? `Đăng ký chuyến đi: ${tripSignup} — ${subjectName}`
      : askAbout
        ? `Khách hỏi về ${askAbout} — ${subjectName}`
        : `Khách liên hệ mới — ${subjectName}`;
  const text = rows.map(([label, value]) => `${label}: ${value}`).join("\n");
  const html = `
      <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; color: #142850;">
        <p>Có khách vừa gửi thông tin trên website Sunshine Center:</p>
        <table style="border-collapse: collapse; width: 100%;">
          ${rows
            .map(
              ([label, value]) =>
                `<tr><td style="padding: 6px 12px 6px 0; vertical-align: top; color: #555; white-space: nowrap;">${escapeHtml(label)}</td><td style="padding: 6px 0; white-space: pre-wrap;">${contactCell(label, value)}</td></tr>`,
            )
            .join("")}
        </table>
      </div>
    `;
  return { subject, text, html };
}

// Gói Resend miễn phí chỉ có 100 email/ngày, dùng chung với email đặt lại mật khẩu. Giới hạn riêng email báo
// khách liên hệ để nếu bị spam (nhiều IP) thì vẫn còn chỗ cho email đặt lại mật khẩu. Yêu cầu vẫn được lưu trong DB.
const INQUIRY_DAILY_CAP = Number(process.env.INQUIRY_NOTIFY_DAILY_CAP) || 50;
const inquiryQuota = { day: "", sent: 0, warned: false };

function vietnamDay(now = Date.now()) {
  return new Date(now + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function takeInquiryQuota(now = Date.now()) {
  const day = vietnamDay(now);
  if (inquiryQuota.day !== day) Object.assign(inquiryQuota, { day, sent: 0, warned: false });
  if (inquiryQuota.sent >= INQUIRY_DAILY_CAP) {
    if (!inquiryQuota.warned) {
      inquiryQuota.warned = true;
      console.warn(`[email] Đã gửi ${INQUIRY_DAILY_CAP} email báo khách hôm nay; các yêu cầu tiếp theo chỉ lưu trong DB.`);
    }
    return false;
  }
  inquiryQuota.sent += 1;
  return true;
}

async function sendInquiryNotification(inquiry) {
  const to = process.env.INQUIRY_NOTIFY_EMAIL;
  if (!to || !process.env.RESEND_API_KEY) return { skipped: true };
  if (!takeInquiryQuota()) return { skipped: true, reason: "daily_cap" };

  const { subject, text, html } = buildInquiryEmail(inquiry);
  const { data, error } = await getResendClient().emails.send({
    from: emailFrom(),
    to,
    subject,
    text,
    html,
    ...(inquiry.email ? { replyTo: inquiry.email } : {}),
  });
  if (error) {
    throw new EmailProviderError(error.message || "Nhà cung cấp email từ chối gửi", { raw: error });
  }
  return data;
}

module.exports = {
  sendResetPasswordEmail,
  sendInquiryNotification,
  buildInquiryEmail,
  EmailProviderError,
  takeInquiryQuota,
};
