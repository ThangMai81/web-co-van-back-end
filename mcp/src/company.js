// Kiến thức tĩnh về Sunshine Center, tổng hợp từ nội dung website (repo web-co-van)
// và schema back-end. Cập nhật file này khi thông tin công ty thay đổi.

export const PROGRAM_CATEGORIES = {
  "trai-he": "Trại hè",
  "leo-nui": "Leo núi / trekking",
  workshop: "Workshop",
  "off-chua-lanh": "Off chữa lành",
};

export const PROGRAM_STATUSES = {
  upcoming: "Sắp diễn ra",
  past: "Đã diễn ra",
};

export const CONCERNS = {
  tim_lai_chinh_minh: "Tìm lại chính mình",
  chua_lanh_ton_thuong: "Chữa lành tổn thương",
  vuot_qua_bat_luc: "Vượt qua cảm giác bất lực",
  dinh_huong_muc_tieu: "Định hướng mục tiêu",
  lam_cha_me_tot_hon: "Làm cha mẹ tốt hơn",
  su_nghiep_be_tac: "Sự nghiệp bế tắc",
  khac: "Điều khác",
};

export const INQUIRY_STATUSES = {
  new: "Mới",
  contacted: "Đã liên hệ",
  closed: "Đã đóng",
};

export const COMPANY_OVERVIEW = `# Sunshine Center

**Sunshine Center** là không gian đồng hành để mỗi người hiểu mình hơn, tìm lại nguồn lực bên trong và bước tiếp theo cách riêng — một nơi thân thiện, yêu thương, gần gũi như gia đình, an toàn để trải lòng và chia sẻ.

- **Nhà sáng lập:** Lê Thị Kim Yến
- **Sứ mệnh (lời nhà sáng lập):** "Tôi dẫn bạn lên những đỉnh núi chưa từng đặt chân, để rồi nhận ra ngọn núi cao nhất nằm ở trong lòng mình. Khi vượt qua giới hạn chưa từng biết đến ấy, đời bỗng hiện ra trọn vẹn sắc màu và ý nghĩa."
- **Ba trụ cột:** Tỉnh thức (dừng lại, nhìn rõ điều quan trọng) · Trí tuệ (hiểu gốc rễ vấn đề để chọn hướng đi sáng suốt) · Yêu thương (không gian an toàn như trở về nhà).
- **Hotline mặc định trên website:** 0935 626 186

## Sản phẩm / dịch vụ
1. **Chương trình trải nghiệm** (Programs) — trại hè, leo núi (vd. chinh phục Fansipan), workshop, "Off chữa lành"; có trạng thái sắp diễn ra / đã diễn ra, đăng ký với giá, số chỗ, hạn chót.
2. **Khóa học** (Courses) — online/offline, có giáo trình theo chương/bài, giảng viên, giá, đánh giá của học viên.
3. **Coaching 1-1** — đội ngũ người đồng hành (coach) với lĩnh vực, phí buổi, lịch trống. Lưu ý: hồ sơ gắn \`isDemo\` là minh hoạ, chưa phải nhân sự thật.
4. **Câu chuyện chuyển hoá** (Testimonials) và **thư viện video** từ các chuyến đi.

## Đăng ký tư vấn (Inquiries)
Khách để lại tên, SĐT, email, tuổi, mối quan tâm (${Object.values(CONCERNS).join(", ")}) và có thể chọn coach mong muốn. Trạng thái: mới → đã liên hệ → đã đóng.

## Hệ thống
- Front-end: Next.js (repo web-co-van), back-end: Express + MongoDB (repo web-co-van-back-end), deploy trên Render.
`;
