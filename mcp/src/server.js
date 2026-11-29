// Định nghĩa MCP server Sunshine Center (dùng chung cho stdio và HTTP).
// Kết nối tới REST API của back-end (SUNSHINE_API_URL) và cung cấp công cụ tra cứu
// + (tuỳ chọn) quản trị nội dung, đăng ký tư vấn cho trợ lý AI.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { request, get, write, unwrap, baseUrl } from "./api.js";
import {
  COMPANY_OVERVIEW,
  PROGRAM_CATEGORIES,
  PROGRAM_STATUSES,
  CONCERNS,
  INQUIRY_STATUSES,
} from "./company.js";

// Công cụ đọc dữ liệu cá nhân của khách (inquiries) và công cụ ghi/xoá nội dung
// chỉ bật khi SUNSHINE_ADMIN=true — mặc định MCP chỉ đọc dữ liệu công khai.
export const adminFromEnv = () => /^(1|true|yes)$/i.test(process.env.SUNSHINE_ADMIN || "");

export const SERVER_INFO = { name: "sunshine-center", version: "1.1.0" };

/**
 * Tạo một MCP server với đầy đủ tool/prompt/resource.
 * @param {{admin?: boolean}} [opts]
 */
export function buildServer({ admin = adminFromEnv() } = {}) {
  const ADMIN = admin;
  const server = new McpServer(SERVER_INFO);

  // ---------- tiện ích ----------
  const json = (value) => ({ content: [{ type: "text", text: JSON.stringify(value, null, 2) }] });
  const text = (value) => ({ content: [{ type: "text", text: value }] });

  function tool(name, config, handler) {
    server.registerTool(name, config, async (args) => {
      try {
        return await handler(args ?? {});
      } catch (err) {
        return { isError: true, content: [{ type: "text", text: err.message || String(err) }] };
      }
    });
  }

  const vnd = (n) => (typeof n === "number" ? `${n.toLocaleString("vi-VN")}đ` : null);

  function summarizeProgram(p) {
    const r = p.registration || {};
    return {
      _id: p._id,
      slug: p.slug,
      title: p.title,
      category: p.category,
      categoryLabel: PROGRAM_CATEGORIES[p.category] || p.category,
      status: p.status,
      format: p.format,
      location: p.location,
      schedule: p.schedule,
      dateStart: p.dateStart,
      theme: p.theme,
      featured: p.featured,
      registration: r.isOpen
        ? {
            isOpen: true,
            price: vnd(r.price),
            seatsLeft: typeof r.seatsTotal === "number" ? r.seatsTotal - (r.seatsTaken || 0) : null,
            seatsTotal: r.seatsTotal ?? null,
            deadline: r.deadline ?? null,
            contactPhone: r.contactPhone ?? null,
          }
        : { isOpen: false },
    };
  }

  function summarizeCoach(c) {
    return {
      slug: c.slug,
      name: c.name,
      title: c.title,
      focusAreas: c.focusAreas,
      sessionFee: c.sessionFee,
      availability: c.availability,
      experienceYears: c.experienceYears,
      isDemo: c.isDemo,
    };
  }

  const enumOf = (obj) => z.enum(Object.keys(obj));

  // MongoDB ObjectId: 24 ký tự hex — báo lỗi sớm thay vì để back-end trả 500/400 khó hiểu.
  const objectId = z
    .string()
    .trim()
    .regex(/^[a-f0-9]{24}$/i, "ID không hợp lệ: cần 24 ký tự hex, lấy từ trường _id của các tool list_*");

  // Số điện thoại Việt Nam: chấp nhận khoảng trắng, dấu chấm, gạch, +84/84; chuẩn hoá về dạng 0xxxxxxxxx.
  const vnPhone = z
    .string()
    .transform((v) => v.replace(/[\s.\-()]/g, "").replace(/^\+?84/, "0"))
    .refine((v) => /^(0[35789]\d{8}|02\d{9})$/.test(v), {
      message: "Số điện thoại không hợp lệ: cần số di động 10 số (03/05/07/08/09…) hoặc số bàn 11 số (02…)",
    });

  // ---------- tài nguyên ----------
  server.registerResource(
    "company-overview",
    "sunshine://company/overview",
    { title: "Tổng quan Sunshine Center", mimeType: "text/markdown" },
    async (uri) => ({ contents: [{ uri: uri.href, mimeType: "text/markdown", text: COMPANY_OVERVIEW }] }),
  );

  // ---------- công cụ công khai ----------
  tool(
    "get_company_overview",
    {
      title: "Tổng quan công ty",
      description:
        "Giới thiệu Sunshine Center: sứ mệnh, nhà sáng lập, giá trị cốt lõi, các dòng sản phẩm, mã danh mục và mã mối quan tâm dùng trong các công cụ khác. Gọi đầu tiên khi cần bối cảnh.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => {
      let coreValues = [];
      try {
        coreValues = unwrap(await get("/api/core-values", { timeoutMs: 15_000 })) || [];
      } catch {
        /* không bắt buộc */
      }
      const values = Array.isArray(coreValues) && coreValues.length
        ? `\n## Giá trị cốt lõi (từ database)\n${coreValues.map((v) => `- ${v.title}`).join("\n")}\n`
        : "";
      const codes = `\n## Mã dùng trong công cụ\n- category chương trình: ${JSON.stringify(PROGRAM_CATEGORIES)}\n- status chương trình: ${JSON.stringify(PROGRAM_STATUSES)}\n- concern (mối quan tâm): ${JSON.stringify(CONCERNS)}\n- status đăng ký tư vấn: ${JSON.stringify(INQUIRY_STATUSES)}\n- API back-end: ${baseUrl()} · chế độ quản trị: ${ADMIN ? "BẬT" : "tắt"}\n`;
      return text(COMPANY_OVERVIEW + values + codes);
    },
  );

  tool(
    "check_backend_health",
    {
      title: "Kiểm tra back-end",
      description: "Kiểm tra back-end có đang chạy không (đồng thời đánh thức server Render nếu đang ngủ).",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => {
      const started = Date.now();
      const data = await request("/health");
      return json({ ...data, apiUrl: baseUrl(), responseMs: Date.now() - started });
    },
  );

  tool(
    "list_programs",
    {
      title: "Danh sách chương trình",
      description:
        "Liệt kê chương trình trải nghiệm (trại hè, leo núi, workshop, off chữa lành) đang hiển thị, kèm tình trạng đăng ký, giá, số chỗ còn lại.",
      inputSchema: {
        status: enumOf(PROGRAM_STATUSES).optional().describe("upcoming = sắp diễn ra, past = đã diễn ra"),
        category: enumOf(PROGRAM_CATEGORIES).optional(),
        sort: z.enum(["newest", "price-asc", "price-desc"]).optional(),
        openOnly: z.boolean().optional().describe("Chỉ lấy chương trình đang mở đăng ký"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ status, category, sort, openOnly }) => {
      let items = unwrap(await get("/api/programs", { query: { status, category, sort } })) || [];
      items = items.map(summarizeProgram);
      if (openOnly) items = items.filter((p) => p.registration.isOpen);
      return json({ count: items.length, programs: items });
    },
  );

  tool(
    "get_program",
    {
      title: "Chi tiết chương trình",
      description: "Lấy toàn bộ thông tin một chương trình theo slug (mô tả, điểm nổi bật, thống kê, ảnh, video, đăng ký).",
      inputSchema: { slug: z.string().min(1) },
      annotations: { readOnlyHint: true },
    },
    async ({ slug }) => json(unwrap(await get(`/api/programs/${encodeURIComponent(slug)}`))),
  );

  tool(
    "list_courses",
    {
      title: "Danh sách khóa học",
      description: "Liệt kê khóa học đang mở, kèm giá, giảng viên, điểm đánh giá.",
      inputSchema: {
        search: z.string().optional().describe("Tìm theo tên khóa học"),
        category: z.string().optional(),
        sort: z.enum(["price-asc", "price-desc", "rating-desc"]).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ search, category, sort }) => {
      const items = unwrap(await get("/api/courses", { query: { search, category, sort } })) || [];
      return json({ count: items.length, courses: items.map((c) => ({ ...c, priceLabel: vnd(c.price) })) });
    },
  );

  tool(
    "get_course",
    {
      title: "Chi tiết khóa học",
      description: "Lấy chi tiết khóa học theo slug: giáo trình, lợi ích, giảng viên, đánh giá, khóa học tương tự.",
      inputSchema: { slug: z.string().min(1) },
      annotations: { readOnlyHint: true },
    },
    async ({ slug }) => json(unwrap(await get(`/api/courses/${encodeURIComponent(slug)}`))),
  );

  tool(
    "list_coaches",
    {
      title: "Danh sách coach",
      description:
        "Liệt kê đội ngũ người đồng hành (coach). Có thể lọc theo lĩnh vực. Hồ sơ isDemo=true là minh hoạ, không được giới thiệu như người thật.",
      inputSchema: {
        focus: z.string().optional().describe("Từ khoá lĩnh vực, ví dụ 'cha mẹ', 'sự nghiệp'"),
        includeDemo: z.boolean().optional().describe("Mặc định true"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ focus, includeDemo = true }) => {
      let items = unwrap(await get("/api/coaches")) || [];
      if (!includeDemo) items = items.filter((c) => !c.isDemo);
      if (focus) {
        const q = focus.toLowerCase();
        items = items.filter((c) =>
          [c.title, c.bio, c.approach, ...(c.focusAreas || [])].join(" ").toLowerCase().includes(q),
        );
      }
      return json({ count: items.length, coaches: items.map(summarizeCoach) });
    },
  );

  tool(
    "get_coach",
    {
      title: "Hồ sơ coach",
      description: "Hồ sơ đầy đủ của một coach theo slug (tiểu sử, cách đồng hành, câu chuyện, kết quả, phí, lịch).",
      inputSchema: { slug: z.string().min(1) },
      annotations: { readOnlyHint: true },
    },
    async ({ slug }) => json(unwrap(await get(`/api/coaches/${encodeURIComponent(slug)}`))),
  );

  tool(
    "list_testimonials",
    {
      title: "Câu chuyện chuyển hoá",
      description: "Liệt kê câu chuyện/cảm nhận của học viên. featuredOnly=true chỉ lấy bài nổi bật trên trang chủ.",
      inputSchema: {
        featuredOnly: z.boolean().optional(),
        limit: z.number().int().min(1).max(100).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ featuredOnly, limit }) => {
      let items = unwrap(await get(featuredOnly ? "/api/testimonials/featured" : "/api/testimonials")) || [];
      if (limit) items = items.slice(0, limit);
      return json({
        count: items.length,
        testimonials: items.map((t) => ({
          _id: t._id,
          name: t.name,
          quote: t.quote,
          story: t.story,
          program: t.program?.title || t.program || null,
          isFeatured: t.isFeatured,
        })),
      });
    },
  );

  tool(
    "list_videos",
    {
      title: "Thư viện video",
      description: "Liệt kê video từ các chuyến đi (YouTube) kèm link xem.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => {
      const items = unwrap(await get("/api/videos")) || [];
      return json(
        items.map((v) => ({ ...v, url: `https://www.youtube.com/watch?v=${v.youtubeId}` })),
      );
    },
  );

  const PLATFORM_GUIDE = {
    facebook: { maxChars: 1200, hashtags: 5, note: "Mở đầu bằng 1 câu chạm cảm xúc, chia đoạn ngắn, emoji vừa phải, kết bằng lời mời đăng ký + hotline." },
    instagram: { maxChars: 600, hashtags: 10, note: "Câu đầu thật cuốn, caption ngắn, hashtag dồn cuối bài." },
    tiktok: { maxChars: 300, hashtags: 5, note: "Viết dạng kịch bản video 30–45 giây: hook 3 giây đầu, 3 cảnh, lời kêu gọi cuối." },
    zalo: { maxChars: 800, hashtags: 0, note: "Giọng thân mật như nhắn tin cho người quen, không hashtag." },
  };
  const TONES = {
    am_ap: "ấm áp, gần gũi như gia đình",
    truyen_cam_hung: "truyền cảm hứng, vượt giới hạn bản thân",
    ngan_gon: "ngắn gọn, thông tin rõ ràng",
    chua_lanh: "nhẹ nhàng, chữa lành, an toàn để trải lòng",
  };

  tool(
    "draft_social_post",
    {
      title: "Chuẩn bị bài đăng mạng xã hội",
      description:
        "Gom dữ liệu thật (chương trình, câu chuyện học viên, video, hotline) thành bản brief để viết bài fanpage/Instagram/TikTok/Zalo cho một chương trình. Bỏ trống programSlug để lấy chương trình sắp diễn ra đang mở đăng ký gần nhất. Trả về dữ kiện + hướng dẫn; bạn viết bài từ đó, KHÔNG bịa thêm số liệu.",
      inputSchema: {
        programSlug: z.string().optional(),
        platform: z.enum(Object.keys(PLATFORM_GUIDE)).optional().describe("Mặc định facebook"),
        tone: z.enum(Object.keys(TONES)).optional().describe("Mặc định am_ap"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ programSlug, platform = "facebook", tone = "am_ap" }) => {
      let program;
      if (programSlug) {
        program = unwrap(await get(`/api/programs/${encodeURIComponent(programSlug)}`));
      } else {
        const upcoming = (unwrap(await get("/api/programs", { query: { status: "upcoming" } })) || [])
          .filter((p) => p.registration?.isOpen)
          .sort((a, b) => new Date(a.dateStart || a.registration?.deadline || 8.64e15) - new Date(b.dateStart || b.registration?.deadline || 8.64e15));
        program = upcoming[0];
        if (!program) throw new Error("Không có chương trình nào đang mở đăng ký — truyền programSlug để viết về chương trình cụ thể.");
      }
      const [stories, videos] = await Promise.all([
        get("/api/testimonials").then(unwrap).catch(() => []),
        get("/api/videos").then(unwrap).catch(() => []),
      ]);
      const pid = String(program._id);
      const related = (stories || []).filter((t) => String(t.program?._id ?? t.program ?? "") === pid);
      const pickStories = (related.length ? related : (stories || []).filter((t) => t.isFeatured)).slice(0, 2);
      const r = program.registration || {};
      const seatsLeft = typeof r.seatsTotal === "number" ? r.seatsTotal - (r.seatsTaken || 0) : null;
      const site = (process.env.SUNSHINE_SITE_URL || "").replace(/\/+$/, "");
      const guide = PLATFORM_GUIDE[platform];
      const base = ["SunshineCenter", "ChuaLanh", "HanhTrinhTimLaiChinhMinh"];
      const byCat = { "leo-nui": ["LeoNui", "Trekking"], "trai-he": ["TraiHe"], workshop: ["Workshop"], "off-chua-lanh": ["OffChuaLanh"] };
      const hashtags = [...base, ...(byCat[program.category] || [])].slice(0, guide.hashtags).map((h) => `#${h}`);
      return json({
        brief: {
          platform,
          tone: TONES[tone],
          maxChars: guide.maxChars,
          style: guide.note,
          rules: [
            "Chỉ dùng dữ kiện trong `facts`; thiếu thì bỏ qua, không bịa giá/ngày/số chỗ.",
            "Giữ giọng Sunshine Center: tỉnh thức, trí tuệ, yêu thương.",
            "Câu chuyện học viên: chỉ trích dẫn phần quote/story có sẵn, ghi tên như trong dữ liệu.",
            "Không hứa hẹn kết quả chữa bệnh/tâm lý.",
          ],
          hashtags,
        },
        facts: {
          title: program.title,
          category: PROGRAM_CATEGORIES[program.category] || program.category,
          theme: program.theme || null,
          schedule: program.schedule,
          location: program.location || null,
          format: program.format,
          highlights: (program.highlights || []).slice(0, 5),
          stats: program.stats || [],
          price: vnd(r.price),
          seatsLeft,
          deadline: r.deadline || null,
          registrationOpen: !!r.isOpen,
          hotline: r.contactPhone || "0935 626 186",
          link: site && program.slug ? `${site}/programs/${program.slug}` : null,
          coverImage: program.coverImage || null,
          video: program.videoUrl || null,
        },
        testimonials: pickStories.map((t) => ({ name: t.name, quote: t.quote || null, story: t.story ? String(t.story).slice(0, 400) : null })),
        moreVideos: (videos || []).slice(0, 2).map((v) => ({ title: v.title, url: `https://www.youtube.com/watch?v=${v.youtubeId}` })),
      });
    },
  );

  tool(
    "get_registration_status",
    {
      title: "Tình trạng đăng ký chương trình",
      description:
        "Các chương trình sắp diễn ra: đang mở/đóng đăng ký, số chỗ còn lại, tỉ lệ lấp đầy, số ngày tới hạn và cảnh báo (sắp hết chỗ, hết chỗ, sắp hết hạn, quá hạn mà vẫn mở).",
      inputSchema: {
        asOf: z.string().optional().describe("Tính tại thời điểm này (ISO), mặc định là bây giờ"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ asOf }) => {
      const now = asOf ? new Date(asOf) : new Date();
      if (Number.isNaN(now.getTime())) throw new Error("asOf không phải ngày hợp lệ");
      const items = unwrap(await get("/api/programs", { query: { status: "upcoming" } })) || [];
      const rows = items.map((p) => {
        const r = p.registration || {};
        const total = typeof r.seatsTotal === "number" ? r.seatsTotal : null;
        const taken = r.seatsTaken || 0;
        const left = total === null ? null : Math.max(total - taken, 0);
        const days = r.deadline ? Math.ceil((new Date(r.deadline) - now) / 86_400_000) : null;
        const alerts = [];
        if (r.isOpen) {
          if (left === 0) alerts.push("Hết chỗ nhưng vẫn mở đăng ký");
          else if (left !== null && left <= Math.max(3, Math.ceil(total * 0.2))) alerts.push(`Sắp hết chỗ (còn ${left})`);
          if (days !== null && days < 0) alerts.push("Đã quá hạn đăng ký nhưng vẫn mở");
          else if (days !== null && days <= 7) alerts.push(`Còn ${days} ngày tới hạn đăng ký`);
          if (!r.price && r.price !== 0) alerts.push("Chưa có giá");
        }
        return {
          _id: p._id,
          slug: p.slug,
          title: p.title,
          schedule: p.schedule,
          isOpen: !!r.isOpen,
          price: vnd(r.price),
          seatsTotal: total,
          seatsTaken: taken,
          seatsLeft: left,
          fillRate: total ? `${Math.round((taken / total) * 100)}%` : null,
          deadline: r.deadline || null,
          daysToDeadline: days,
          alerts,
        };
      });
      rows.sort((a, b) => b.alerts.length - a.alerts.length || (a.daysToDeadline ?? 1e9) - (b.daysToDeadline ?? 1e9));
      return json({
        asOf: now.toISOString(),
        open: rows.filter((r) => r.isOpen).length,
        closed: rows.filter((r) => !r.isOpen).length,
        needAttention: rows.filter((r) => r.alerts.length).length,
        programs: rows,
      });
    },
  );

  // Bỏ dấu tiếng Việt để tìm kiếm "fansipan" khớp "Fansipan", "chua lanh" khớp "chữa lành".
  const fold = (s) =>
    String(s ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase();

  tool(
    "search_sunshine",
    {
      title: "Tìm kiếm tổng hợp",
      description:
        "Tìm một lần trên chương trình, khóa học, coach và câu chuyện học viên (không phân biệt dấu). Dùng khi chưa biết thông tin nằm ở đâu.",
      inputSchema: {
        query: z.string().min(2).describe("Từ khoá, vd 'fansipan', 'cha me', 'chữa lành'"),
        limit: z.number().int().min(1).max(20).optional().describe("Số kết quả mỗi loại, mặc định 5"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ query, limit = 5 }) => {
      const terms = fold(query).split(/\s+/).filter(Boolean);
      const rank = (items, fields) =>
        (items || [])
          .map((it) => {
            const hay = fold(fields(it).flat().join(" "));
            const score = terms.reduce((n, t) => n + (hay.includes(t) ? 1 : 0), 0);
            return { it, score };
          })
          .filter((x) => x.score === terms.length)
          .slice(0, limit)
          .map((x) => x.it);
      const safe = (p) => p.then(unwrap).catch(() => []);
      const [programs, courses, coaches, stories] = await Promise.all([
        safe(get("/api/programs")),
        safe(get("/api/courses")),
        safe(get("/api/coaches")),
        safe(get("/api/testimonials")),
      ]);
      const result = {
        query,
        programs: rank(programs, (p) => [p.title, p.theme, p.location, p.description, p.highlights || [], PROGRAM_CATEGORIES[p.category] || ""]).map(summarizeProgram),
        courses: rank(courses, (c) => [c.title, c.slogan, c.targetAudience, c.category || ""]).map((c) => ({ slug: c.slug, title: c.title, slogan: c.slogan, price: vnd(c.price) })),
        coaches: rank(coaches, (c) => [c.name, c.title, c.bio, c.approach, c.focusAreas || []]).map(summarizeCoach),
        testimonials: rank(stories, (t) => [t.name, t.quote, t.story, t.program?.title || ""]).map((t) => ({ _id: t._id, name: t.name, quote: t.quote, program: t.program?.title || null })),
      };
      result.total = result.programs.length + result.courses.length + result.coaches.length + result.testimonials.length;
      return json(result);
    },
  );

  tool(
    "recommend_offerings",
    {
      title: "Gợi ý chương trình / coach phù hợp",
      description:
        "Từ mối quan tâm của khách (concern), gợi ý chương trình sắp diễn ra đang mở đăng ký, khóa học và coach phù hợp để tư vấn.",
      inputSchema: {
        concern: enumOf(CONCERNS),
        note: z.string().optional().describe("Mô tả thêm của khách, dùng làm từ khoá tìm coach"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ concern, note }) => {
      const [programs, courses, coaches] = await Promise.all([
        get("/api/programs", { query: { status: "upcoming" } }).then(unwrap).catch(() => []),
        get("/api/courses").then(unwrap).catch(() => []),
        get("/api/coaches").then(unwrap).catch(() => []),
      ]);
      const keywords = [CONCERNS[concern], note]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .split(/[\s,.;]+/)
        .filter((w) => w.length > 2);
      const score = (s) => keywords.reduce((n, w) => n + (s.toLowerCase().includes(w) ? 1 : 0), 0);
      const rankedCoaches = (coaches || [])
        .map((c) => ({ c, s: score([c.title, c.bio, c.approach, ...(c.focusAreas || [])].join(" ")) }))
        .sort((a, b) => b.s - a.s)
        .slice(0, 3)
        .map(({ c, s }) => ({ ...summarizeCoach(c), matchScore: s }));
      return json({
        concern: CONCERNS[concern],
        upcomingPrograms: (programs || []).map(summarizeProgram).filter((p) => p.registration.isOpen),
        courses: (courses || []).slice(0, 5).map((c) => ({ slug: c.slug, title: c.title, slogan: c.slogan, price: vnd(c.price) })),
        suggestedCoaches: rankedCoaches,
        reminder: "Coach có isDemo=true là hồ sơ minh hoạ — không giới thiệu như người thật.",
      });
    },
  );

  // ---------- công cụ quản trị (SUNSHINE_ADMIN=true) ----------
  if (ADMIN) {
    const fetchInquiries = async () => unwrap(await get("/api/inquiries", { fresh: true })) || [];

    tool(
      "list_inquiries",
      {
        title: "Danh sách đăng ký tư vấn",
        description:
          "[Quản trị] Liệt kê khách đăng ký tư vấn (có thông tin cá nhân: tên, SĐT, email). Lọc theo trạng thái, mối quan tâm, coach, khoảng ngày.",
        inputSchema: {
          status: enumOf(INQUIRY_STATUSES).optional(),
          concern: enumOf(CONCERNS).optional(),
          coachName: z.string().optional(),
          since: z.string().optional().describe("Ngày bắt đầu, ISO (vd 2026-11-01)"),
          until: z.string().optional().describe("Ngày kết thúc, ISO"),
          limit: z.number().int().min(1).max(500).optional().describe("Mặc định 50"),
        },
        annotations: { readOnlyHint: true },
      },
      async ({ status, concern, coachName, since, until, limit = 50 }) => {
        let items = await fetchInquiries();
        if (status) items = items.filter((i) => i.status === status);
        if (concern) items = items.filter((i) => i.concern === concern);
        if (coachName) items = items.filter((i) => (i.coachName || "").toLowerCase().includes(coachName.toLowerCase()));
        if (since) items = items.filter((i) => new Date(i.createdAt) >= new Date(since));
        if (until) items = items.filter((i) => new Date(i.createdAt) <= new Date(until));
        const total = items.length;
        items = items.slice(0, limit).map((i) => ({
          _id: i._id,
          createdAt: i.createdAt,
          name: i.name,
          phone: i.phone,
          email: i.email,
          age: i.age,
          concern: CONCERNS[i.concern] || i.concern,
          concernDetail: i.concernDetail,
          coachName: i.coachName,
          status: INQUIRY_STATUSES[i.status] || i.status,
        }));
        return json({ total, returned: items.length, inquiries: items });
      },
    );

    // Mối quan tâm → loại chương trình phù hợp (ưu tiên theo thứ tự)
    const CONCERN_CATEGORIES = {
      tim_lai_chinh_minh: ["leo-nui", "off-chua-lanh"],
      chua_lanh_ton_thuong: ["off-chua-lanh", "workshop"],
      vuot_qua_bat_luc: ["leo-nui", "off-chua-lanh"],
      dinh_huong_muc_tieu: ["workshop", "leo-nui"],
      lam_cha_me_tot_hon: ["trai-he", "workshop"],
      su_nghiep_be_tac: ["workshop", "leo-nui"],
      khac: [],
    };

    tool(
      "prepare_followups",
      {
        title: "Chuẩn bị gọi lại khách mới",
        description:
          "[Quản trị] Với mỗi khách đăng ký trạng thái 'mới': số ngày đã chờ, mức ưu tiên, tên xưng hô, chương trình đang mở phù hợp với mối quan tâm, coach phù hợp (hoặc coach khách đã chọn). Dùng để soạn tin nhắn/cuộc gọi chăm sóc.",
        inputSchema: {
          limit: z.number().int().min(1).max(50).optional().describe("Mặc định 10, khách chờ lâu nhất trước"),
        },
        annotations: { readOnlyHint: true },
      },
      async ({ limit = 10 }) => {
        const [inquiries, programs, coaches] = await Promise.all([
          fetchInquiries(),
          get("/api/programs", { query: { status: "upcoming" } }).then(unwrap).catch(() => []),
          get("/api/coaches").then(unwrap).catch(() => []),
        ]);
        const open = (programs || []).filter((p) => p.registration?.isOpen);
        const now = Date.now();
        const pickCoach = (i) => {
          const realCoaches = (coaches || []).filter((c) => !c.isDemo);
          if (i.coachName) {
            const chosen = (coaches || []).find((c) => fold(c.name) === fold(i.coachName));
            return { name: i.coachName, chosenByCustomer: true, isDemo: chosen?.isDemo ?? null, slug: chosen?.slug ?? null };
          }
          const words = fold([CONCERNS[i.concern], i.concernDetail].join(" ")).split(/\s+/).filter((w) => w.length > 2);
          const best = realCoaches
            .map((c) => ({ c, s: words.filter((w) => fold([c.title, c.bio, ...(c.focusAreas || [])].join(" ")).includes(w)).length }))
            .sort((a, b) => b.s - a.s)[0];
          return best && best.s > 0 ? { name: best.c.name, slug: best.c.slug, chosenByCustomer: false, isDemo: false } : null;
        };
        const rows = (inquiries || [])
          .filter((i) => i.status === "new")
          .map((i) => {
            const waitingDays = Math.floor((now - new Date(i.createdAt).getTime()) / 86_400_000);
            const cats = CONCERN_CATEGORIES[i.concern] || [];
            const ranked = [...open].sort((a, b) => {
              const ra = cats.indexOf(a.category), rb = cats.indexOf(b.category);
              return (ra < 0 ? 99 : ra) - (rb < 0 ? 99 : rb);
            });
            const nameParts = String(i.name || "").trim().split(/\s+/);
            return {
              _id: i._id,
              name: i.name,
              callName: nameParts[nameParts.length - 1] || i.name,
              age: i.age,
              phone: i.phone,
              email: i.email,
              concern: CONCERNS[i.concern] || i.concern,
              concernDetail: i.concernDetail || "",
              registeredAt: i.createdAt,
              waitingDays,
              priority: waitingDays >= 3 ? "cao — đã chờ lâu" : waitingDays >= 1 ? "trung bình" : "mới đăng ký hôm nay",
              suggestedPrograms: ranked
                .filter((p) => !cats.length || cats.includes(p.category))
                .slice(0, 2)
                .map(summarizeProgram),
              coach: pickCoach(i),
            };
          })
          .sort((a, b) => b.waitingDays - a.waitingDays)
          .slice(0, limit);
        return json({
          totalNew: (inquiries || []).filter((i) => i.status === "new").length,
          returned: rows.length,
          followups: rows,
          afterContact: "Sau khi liên hệ, gọi update_inquiry_status với status=contacted.",
        });
      },
    );

    tool(
      "inquiry_stats",
      {
        title: "Thống kê đăng ký tư vấn",
        description: "[Quản trị] Thống kê lượng đăng ký theo trạng thái, mối quan tâm, coach, độ tuổi và theo ngày.",
        inputSchema: { days: z.number().int().min(1).max(3650).optional().describe("Số ngày gần nhất, mặc định 30") },
        annotations: { readOnlyHint: true },
      },
      async ({ days = 30 }) => {
        const from = Date.now() - days * 86_400_000;
        const items = (await fetchInquiries()).filter((i) => new Date(i.createdAt).getTime() >= from);
        const count = (key) =>
          items.reduce((acc, i) => {
            const k = key(i) || "(trống)";
            acc[k] = (acc[k] || 0) + 1;
            return acc;
          }, {});
        const ageBucket = (a) => (a < 18 ? "<18" : a < 25 ? "18-24" : a < 35 ? "25-34" : a < 45 ? "35-44" : "45+");
        return json({
          periodDays: days,
          total: items.length,
          byStatus: count((i) => INQUIRY_STATUSES[i.status] || i.status),
          byConcern: count((i) => CONCERNS[i.concern] || i.concern),
          byCoach: count((i) => i.coachName),
          byAge: count((i) => ageBucket(Number(i.age))),
          byDay: count((i) => new Date(i.createdAt).toISOString().slice(0, 10)),
        });
      },
    );

    tool(
      "export_inquiries_csv",
      {
        title: "Xuất danh sách khách ra CSV",
        description:
          "[Quản trị] Xuất đăng ký tư vấn ra CSV (UTF-8, mở được bằng Excel/Google Sheets) để gọi lại khách. Có thể lưu thẳng ra file trên máy chạy MCP.",
        inputSchema: {
          status: enumOf(INQUIRY_STATUSES).optional(),
          concern: enumOf(CONCERNS).optional(),
          since: z.string().optional().describe("Ngày bắt đầu, ISO (vd 2026-11-01)"),
          outputPath: z.string().optional().describe("Đường dẫn tuyệt đối để lưu file .csv; bỏ trống thì trả nội dung CSV"),
          overwrite: z.boolean().optional().describe("Cho phép ghi đè file đã có (mặc định không)"),
        },
      },
      async ({ status, concern, since, outputPath, overwrite = false }) => {
        let items = await fetchInquiries();
        if (status) items = items.filter((i) => i.status === status);
        if (concern) items = items.filter((i) => i.concern === concern);
        if (since) items = items.filter((i) => new Date(i.createdAt) >= new Date(since));
        const cols = [
          ["Ngày đăng ký", (i) => (i.createdAt ? new Date(i.createdAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : "")],
          ["Họ tên", (i) => i.name],
          ["Số điện thoại", (i) => i.phone],
          ["Email", (i) => i.email],
          ["Tuổi", (i) => i.age],
          ["Mối quan tâm", (i) => CONCERNS[i.concern] || i.concern],
          ["Chi tiết", (i) => i.concernDetail],
          ["Coach mong muốn", (i) => i.coachName],
          ["Trạng thái", (i) => INQUIRY_STATUSES[i.status] || i.status],
          ["ID", (i) => i._id],
        ];
        const cell = (v) => {
          let s = v === undefined || v === null ? "" : String(v);
          // Chặn công thức Excel (CSV injection) từ dữ liệu khách nhập
          if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
          return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        };
        const csv =
          "﻿" +
          [cols.map(([h]) => cell(h)).join(","), ...items.map((i) => cols.map(([, f]) => cell(f(i))).join(","))].join("\r\n") +
          "\r\n";
        if (!outputPath) return text(csv);
        const { writeFile } = await import("node:fs/promises");
        const { isAbsolute } = await import("node:path");
        if (!isAbsolute(outputPath)) throw new Error("outputPath phải là đường dẫn tuyệt đối");
        if (!outputPath.toLowerCase().endsWith(".csv")) throw new Error("outputPath phải có đuôi .csv");
        try {
          await writeFile(outputPath, csv, { encoding: "utf8", flag: overwrite ? "w" : "wx" });
        } catch (err) {
          if (err.code === "EEXIST") throw new Error(`File đã tồn tại: ${outputPath} (đặt overwrite=true để ghi đè)`);
          throw err;
        }
        return json({ saved: outputPath, rows: items.length });
      },
    );

    tool(
      "create_inquiry",
      {
        title: "Tạo đăng ký tư vấn",
        description: "[Quản trị] Ghi nhận một khách đăng ký tư vấn (ví dụ khách gọi điện / nhắn fanpage).",
        inputSchema: {
          name: z.string().min(1),
          phone: vnPhone,
          email: z.string().email(),
          age: z.number().int().min(1).max(120),
          concern: enumOf(CONCERNS),
          concernDetail: z.string().optional(),
          coachName: z.string().optional(),
        },
      },
      async (args) => json(unwrap(await write("/api/inquiries", "POST", args))),
    );

    tool(
      "update_inquiry_status",
      {
        title: "Cập nhật trạng thái khách",
        description:
          "[Quản trị] Đổi trạng thái một đăng ký tư vấn theo _id (lấy từ list_inquiries): new = mới, contacted = đã liên hệ, closed = đã đóng.",
        inputSchema: { id: objectId, status: enumOf(INQUIRY_STATUSES) },
        annotations: { idempotentHint: true },
      },
      async ({ id, status }) => {
        const updated = unwrap(await write(`/api/inquiries/${encodeURIComponent(id)}/status`, "PATCH", { status }));
        return json({ _id: updated?._id ?? id, name: updated?.name, status: INQUIRY_STATUSES[updated?.status] || status });
      },
    );

    const programFields = {
      title: z.string(),
      category: enumOf(PROGRAM_CATEGORIES),
      status: enumOf(PROGRAM_STATUSES),
      format: z.enum(["online", "offline"]),
      schedule: z.string().describe("Lịch dạng chữ, vd 'Tháng 12/2026, 3 ngày 2 đêm'"),
      description: z.string(),
      location: z.string(),
      dateStart: z.string().describe("ISO date"),
      theme: z.string(),
      highlights: z.array(z.string()),
      coverImage: z.string().url(),
      videoUrl: z.string(),
      gallery: z.array(z.string().url()),
      stats: z.array(z.object({ label: z.string(), value: z.string() })),
      registration: z.object({
        isOpen: z.boolean().optional(),
        price: z.number().optional(),
        seatsTotal: z.number().int().optional(),
        seatsTaken: z.number().int().optional(),
        deadline: z.string().optional(),
        contactPhone: z.string().optional(),
      }),
      featured: z.boolean(),
      order: z.number(),
      isActive: z.boolean(),
    };
    const optional = (shape) => Object.fromEntries(Object.entries(shape).map(([k, v]) => [k, v.optional()]));

    tool(
      "create_program",
      {
        title: "Tạo chương trình",
        description: "[Quản trị] Tạo chương trình mới (slug tự sinh từ tiêu đề). Ảnh truyền dưới dạng URL.",
        inputSchema: {
          ...optional(programFields),
          title: programFields.title,
          category: programFields.category,
          status: programFields.status,
          format: programFields.format,
          schedule: programFields.schedule,
          description: programFields.description,
        },
      },
      async (args) => json(unwrap(await write("/api/programs", "POST", args))),
    );

    tool(
      "update_program",
      {
        title: "Cập nhật chương trình",
        description:
          "[Quản trị] Cập nhật một chương trình theo _id (lấy từ list_programs). Chỉ gửi các trường cần đổi. Lưu ý: `registration` được ghi đè toàn bộ, nên gửi đủ các trường đăng ký.",
        inputSchema: { id: objectId, ...optional(programFields) },
        annotations: { idempotentHint: true },
      },
      async ({ id, ...changes }) =>
        json(unwrap(await write(`/api/programs/${encodeURIComponent(id)}`, "PATCH", changes))),
    );

    tool(
      "hide_program",
      {
        title: "Ẩn chương trình",
        description: "[Quản trị] Ẩn (xoá mềm) một chương trình theo _id — đặt isActive=false, có thể bật lại bằng update_program.",
        inputSchema: { id: objectId },
        annotations: { destructiveHint: true, idempotentHint: true },
      },
      async ({ id }) => json(await write(`/api/programs/${encodeURIComponent(id)}`, "DELETE")),
    );

    const courseFields = {
      title: z.string(),
      slug: z.string(),
      description: z.string(),
      schedule: z.string(),
      format: z.string(),
      targetAudience: z.string(),
      highlights: z.array(z.string()),
      slogan: z.string(),
      contact: z.object({ name: z.string().optional(), phone: z.string().optional(), fanpage: z.string().optional() }),
      isActive: z.boolean(),
    };

    tool(
      "create_course",
      {
        title: "Tạo khóa học",
        description: "[Quản trị] Tạo khóa học mới (thông tin cơ bản). slug bắt buộc, viết thường không dấu.",
        inputSchema: { ...optional(courseFields), title: courseFields.title, slug: courseFields.slug },
      },
      async (args) => json(unwrap(await write("/api/courses", "POST", args))),
    );

    tool(
      "update_course",
      {
        title: "Cập nhật khóa học",
        description: "[Quản trị] Cập nhật thông tin cơ bản của khóa học theo _id.",
        inputSchema: { id: objectId, ...optional(courseFields) },
        annotations: { idempotentHint: true },
      },
      async ({ id, ...changes }) =>
        json(unwrap(await write(`/api/courses/${encodeURIComponent(id)}`, "PUT", changes))),
    );

    tool(
      "add_video",
      {
        title: "Thêm video",
        description: "[Quản trị] Thêm video YouTube vào thư viện. Nhận ID hoặc link YouTube.",
        inputSchema: {
          title: z.string().min(1),
          youtube: z.string().min(5).describe("YouTube ID hoặc URL"),
          place: z.string().optional().describe("vd 'Sơn La · Núi'"),
          durationLabel: z.string().optional().describe("vd '04:12'"),
          order: z.number().optional(),
        },
      },
      async ({ youtube, ...rest }) => {
        const m = youtube.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/);
        const youtubeId = m ? m[1] : youtube.trim();
        return json(unwrap(await write("/api/videos", "POST", { ...rest, youtubeId })));
      },
    );

    tool(
      "update_video",
      {
        title: "Cập nhật / ẩn video",
        description: "[Quản trị] Sửa video theo _id; đặt isActive=false để ẩn.",
        inputSchema: {
          id: objectId,
          title: z.string().optional(),
          place: z.string().optional(),
          durationLabel: z.string().optional(),
          order: z.number().optional(),
          isActive: z.boolean().optional(),
        },
        annotations: { idempotentHint: true },
      },
      async ({ id, ...changes }) =>
        json(unwrap(await write(`/api/videos/${encodeURIComponent(id)}`, "PUT", changes))),
    );

    tool(
      "hide_course",
      {
        title: "Ẩn khóa học",
        description: "[Quản trị] Ẩn (xoá mềm) khóa học theo _id — đặt isActive=false, bật lại bằng update_course.",
        inputSchema: { id: objectId },
        annotations: { destructiveHint: true, idempotentHint: true },
      },
      async ({ id }) => json(await write(`/api/courses/${encodeURIComponent(id)}`, "DELETE")),
    );

    // ----- chi tiết khóa học -----
    async function resolveCourseId({ courseId, courseSlug }) {
      if (courseId) return courseId;
      if (!courseSlug) throw new Error("Cần courseId hoặc courseSlug");
      const courses = unwrap(await get("/api/courses", { fresh: true })) || [];
      const found = courses.find((c) => c.slug === courseSlug);
      if (!found) throw new Error(`Không tìm thấy khóa học có slug "${courseSlug}"`);
      return found._id;
    }

    const lessonSchema = z.object({
      title: z.string().min(1),
      format: z.enum(["online", "offline"]).optional(),
      scheduledAt: z.string().optional().describe("ISO date"),
      durationHours: z.number().min(0).optional(),
    });

    tool(
      "upsert_course_detail",
      {
        title: "Cập nhật chi tiết khóa học",
        description:
          "[Quản trị] Tạo/cập nhật phần chi tiết của khóa học (giá, giảng viên, giáo trình, lợi ích, ảnh, video). Chỉ gửi trường cần đổi; các mảng (curriculum, benefits, descriptionBullets) được thay thế toàn bộ.",
        inputSchema: {
          courseId: objectId.optional(),
          courseSlug: z.string().optional().describe("Dùng thay courseId"),
          category: z.string().optional(),
          price: z.number().min(0).optional(),
          originalPrice: z.number().min(0).optional(),
          durationLabel: z.string().optional().describe("vd '2 tháng'"),
          totalDurationLabel: z.string().optional().describe("vd '8 tiếng'"),
          thumbnail: z.string().url().optional(),
          videoUrl: z.string().optional(),
          instructor: z.object({ name: z.string().optional(), title: z.string().optional(), avatar: z.string().optional() }).optional(),
          descriptionBullets: z.array(z.string()).optional(),
          benefits: z.array(z.string()).optional(),
          curriculum: z.array(z.object({ title: z.string().min(1), lessons: z.array(lessonSchema).optional() })).optional(),
        },
        annotations: { idempotentHint: true },
      },
      async ({ courseId, courseSlug, ...changes }) => {
        if (changes.originalPrice !== undefined && changes.price !== undefined && changes.originalPrice < changes.price) {
          throw new Error("originalPrice (giá gốc) phải lớn hơn hoặc bằng price (giá bán)");
        }
        const id = await resolveCourseId({ courseId, courseSlug });
        return json(unwrap(await write(`/api/course-details/${encodeURIComponent(id)}`, "PUT", changes)));
      },
    );

    // ----- câu chuyện học viên -----
    async function resolveProgramId({ programId, programSlug }) {
      if (programId) return programId;
      if (!programSlug) return undefined;
      const p = unwrap(await get(`/api/programs/${encodeURIComponent(programSlug)}`, { fresh: true }));
      if (!p?._id) throw new Error(`Không tìm thấy chương trình có slug "${programSlug}"`);
      return p._id;
    }

    const testimonialFields = {
      name: z.string().min(1).describe("Tên người chia sẻ"),
      quote: z.string().optional().describe("Câu trích ngắn"),
      story: z.string().min(1).describe("Nội dung câu chuyện"),
      image: z.string().url().optional(),
      programId: objectId.optional(),
      programSlug: z.string().optional().describe("Gắn với chương trình (dùng thay programId)"),
      isFeatured: z.boolean().optional().describe("Hiện ở trang chủ"),
      isActive: z.boolean().optional(),
    };

    tool(
      "create_testimonial",
      {
        title: "Thêm câu chuyện học viên",
        description:
          "[Quản trị] Thêm câu chuyện chuyển hoá của học viên. Chỉ đăng khi đã có sự đồng ý của người chia sẻ.",
        inputSchema: testimonialFields,
      },
      async ({ programId, programSlug, ...data }) => {
        const program = await resolveProgramId({ programId, programSlug });
        return json(unwrap(await write("/api/testimonials", "POST", { ...data, ...(program ? { program } : {}) })));
      },
    );

    tool(
      "update_testimonial",
      {
        title: "Sửa / ẩn câu chuyện",
        description: "[Quản trị] Sửa câu chuyện theo _id (lấy từ list_testimonials). isActive=false để ẩn, isFeatured để đưa lên trang chủ.",
        inputSchema: {
          id: objectId,
          ...Object.fromEntries(Object.entries(testimonialFields).map(([k, v]) => [k, v.optional()])),
        },
        annotations: { idempotentHint: true },
      },
      async ({ id, programId, programSlug, ...changes }) => {
        const program = await resolveProgramId({ programId, programSlug });
        if (program) changes.program = program;
        return json(unwrap(await write(`/api/testimonials/${encodeURIComponent(id)}`, "PUT", changes)));
      },
    );

    // ----- giá trị cốt lõi -----
    tool(
      "upsert_core_value",
      {
        title: "Thêm / sửa giá trị cốt lõi",
        description: "[Quản trị] Không có id → thêm mới (cần title, colorTag). Có id → sửa các trường gửi lên.",
        inputSchema: {
          id: objectId.optional(),
          title: z.string().optional(),
          colorTag: z.string().regex(/^#[0-9a-fA-F]{3,8}$/, "colorTag phải là mã màu hex, vd #ffcc00").optional(),
          order: z.number().optional(),
        },
      },
      async ({ id, ...data }) => {
        if (id) return json(unwrap(await write(`/api/core-values/${encodeURIComponent(id)}`, "PATCH", data)));
        if (!data.title || !data.colorTag) throw new Error("Thêm mới cần title và colorTag");
        return json(unwrap(await write("/api/core-values", "POST", data)));
      },
    );

    tool(
      "delete_core_value",
      {
        title: "Xoá giá trị cốt lõi",
        description: "[Quản trị] XOÁ HẲN một giá trị cốt lõi (không khôi phục được). Phải truyền confirm=true.",
        inputSchema: { id: objectId, confirm: z.literal(true).describe("Xác nhận xoá vĩnh viễn") },
        annotations: { destructiveHint: true },
      },
      async ({ id }) => json(await write(`/api/core-values/${encodeURIComponent(id)}`, "DELETE")),
    );
  }

  // ---------- prompt mẫu ----------
  server.registerPrompt(
    "tu_van_khach_hang",
    {
      title: "Tư vấn khách hàng",
      description: "Đóng vai tư vấn viên Sunshine Center, gợi ý chương trình/coach phù hợp với khách.",
      argsSchema: { tinh_trang: z.string().describe("Khách đang gặp điều gì / mong muốn gì") },
    },
    ({ tinh_trang }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `Bạn là tư vấn viên ấm áp của Sunshine Center. Khách chia sẻ: "${tinh_trang}".
  1. Gọi get_company_overview để nắm bối cảnh, chọn mã concern phù hợp nhất.
  2. Gọi recommend_offerings với concern đó.
  3. Trả lời khách bằng tiếng Việt, lắng nghe trước, rồi gợi ý tối đa 2 chương trình/khóa học và 1-2 coach (không giới thiệu hồ sơ demo như người thật), kèm cách đăng ký. Không chẩn đoán y khoa; nếu khách có dấu hiệu khủng hoảng, khuyên liên hệ chuyên gia y tế.`,
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    "bao_cao_tuan",
    {
      title: "Báo cáo tuần",
      description: "[Quản trị] Tổng hợp tình hình đăng ký tư vấn và chương trình sắp tới trong 7 ngày.",
      argsSchema: {},
    },
    () => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: "Gọi inquiry_stats với days=7, list_inquiries với status=new, và list_programs với status=upcoming. Viết báo cáo tuần ngắn gọn bằng tiếng Việt: số đăng ký mới, mối quan tâm nổi bật, khách chưa được liên hệ cần gọi lại, chương trình sắp diễn ra còn bao nhiêu chỗ và hạn đăng ký.",
          },
        },
      ],
    }),
  );

  if (ADMIN) {
    server.registerPrompt(
      "cham_soc_khach_moi",
      {
        title: "Chăm sóc khách mới",
        description: "[Quản trị] Soạn tin nhắn Zalo/SMS và gợi ý nội dung cuộc gọi cho từng khách đăng ký mới.",
        argsSchema: { so_khach: z.string().optional().describe("Số khách tối đa, mặc định 10") },
      },
      ({ so_khach }) => ({
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: `Gọi prepare_followups${so_khach ? ` với limit=${Number(so_khach) || 10}` : ""}. Với từng khách (ưu tiên khách chờ lâu), viết bằng tiếng Việt:
1. Tin nhắn Zalo/SMS ngắn (≤ 400 ký tự), xưng hô bằng callName, ấm áp, nhắc đúng mối quan tâm của khách, giới thiệu Sunshine Center, mời một cuộc trò chuyện 15 phút; nếu có chương trình gợi ý thì nhắc nhẹ 1 chương trình (tên, lịch) — không ép mua.
2. 3 câu hỏi mở để dùng khi gọi điện.
Quy tắc: chỉ dùng dữ kiện tool trả về; không giới thiệu coach có isDemo=true như người thật; không chẩn đoán hay hứa chữa khỏi; nếu concernDetail có dấu hiệu khủng hoảng/tự hại, đánh dấu "CẦN GỌI NGAY" và khuyên kết nối chuyên gia y tế.
Cuối cùng nhắc người dùng cập nhật trạng thái bằng update_inquiry_status sau khi liên hệ. Không tự gọi update_inquiry_status.`,
            },
          },
        ],
      }),
    );
  }

  server.registerPrompt(
    "soan_bai_fanpage",
    {
      title: "Soạn bài đăng fanpage",
      description: "Viết bài quảng bá chương trình từ dữ liệu thật (dùng draft_social_post).",
      argsSchema: {
        chuong_trinh: z.string().optional().describe("Slug chương trình; bỏ trống = chương trình đang mở đăng ký gần nhất"),
        nen_tang: z.string().optional().describe("facebook | instagram | tiktok | zalo"),
      },
    },
    ({ chuong_trinh, nen_tang }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `Gọi draft_social_post${chuong_trinh ? ` với programSlug="${chuong_trinh}"` : ""}${nen_tang ? `, platform="${nen_tang}"` : ""}. Viết 2 phương án bài đăng tiếng Việt theo đúng brief (độ dài, giọng, quy tắc), dùng hashtag gợi ý. Cuối cùng liệt kê những dữ kiện còn thiếu mà nên bổ sung trước khi đăng.`,
          },
        },
      ],
    }),
  );

  return server;
}
