/** Ghép dữ liệu thành hành trình của một người. Tách khỏi controller để kiểm thử không cần database. */

/** Năm của chương trình: theo dateStart (giờ Việt Nam), không có thì lấy năm đầu tiên ghi trong lịch dạng chữ. */
function programYear(program) {
  if (program.dateStart) return new Date(new Date(program.dateStart).getTime() + 7 * 3600_000).getUTCFullYear();
  const match = /\b(20\d{2})\b/.exec(program.schedule || "");
  return match ? Number(match[1]) : null;
}

/** Phiếu mới có programSlug; phiếu cũ chỉ có dòng "Hỏi về: chương trình <tên>" do form tự ghi. */
function inquiryProgramSlug(inquiry, programs) {
  if (inquiry.programSlug) return inquiry.programSlug;
  const match = /^Hỏi về: chương trình (.+)$/m.exec(inquiry.concernDetail || "");
  if (!match) return null;
  const title = match[1].trim();
  return programs.find((program) => program.title.trim() === title)?.slug ?? null;
}

/** status: "joined" = trung tâm xác nhận đã đi; "registered" = mới gửi đăng ký. Đã đi thì không hiện lại là đăng ký. */
function buildJourney({ programs, members, inquiries }) {
  const status = new Map();
  for (const inquiry of inquiries) {
    const slug = inquiryProgramSlug(inquiry, programs);
    if (slug) status.set(slug, "registered");
  }
  for (const member of members) status.set(member.programSlug, "joined");
  return programs
    .filter((program) => status.has(program.slug))
    .map((program) => ({
      programSlug: program.slug,
      title: program.title,
      schedule: program.schedule,
      category: program.category,
      year: programYear(program),
      status: status.get(program.slug),
    }));
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const isSlug = (value) => typeof value === "string" && value.length <= 120 && SLUG.test(value);

module.exports = { programYear, inquiryProgramSlug, buildJourney, isSlug };
