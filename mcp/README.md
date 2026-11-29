# Sunshine Center MCP

MCP server cho phép trợ lý AI (Claude Desktop, Claude Code, Cursor…) tra cứu và quản lý dữ liệu Sunshine Center qua REST API của back-end này.

## Công cụ

**Công khai (luôn bật, chỉ đọc)**

| Tool | Việc làm |
|---|---|
| `get_company_overview` | Sứ mệnh, nhà sáng lập, giá trị cốt lõi, dòng sản phẩm, các mã danh mục |
| `check_backend_health` | Kiểm tra / đánh thức back-end trên Render |
| `list_programs`, `get_program` | Chương trình (trại hè, leo núi, workshop, off chữa lành): lịch, giá, số chỗ còn lại |
| `list_courses`, `get_course` | Khóa học, giáo trình, đánh giá |
| `list_coaches`, `get_coach` | Đội ngũ coach, lọc theo lĩnh vực |
| `list_testimonials`, `list_videos` | Câu chuyện học viên, thư viện video |
| `get_registration_status` | Chương trình sắp tới: chỗ còn lại, tỉ lệ lấp đầy, số ngày tới hạn, cảnh báo cần xử lý |
| `search_sunshine` | Tìm một lần trên chương trình, khóa học, coach, câu chuyện (không phân biệt dấu) |
| `draft_social_post` | Gom dữ liệu thật của chương trình + câu chuyện + video thành brief viết bài Facebook / Instagram / TikTok / Zalo |
| `recommend_offerings` | Từ mối quan tâm của khách, gợi ý chương trình / khóa học / coach |

**Quản trị (chỉ bật khi `SUNSHINE_ADMIN=true`)**

| Tool | Việc làm |
|---|---|
| `prepare_followups` | Danh sách khách mới cần gọi lại: số ngày chờ, ưu tiên, chương trình + coach phù hợp |
| `list_inquiries`, `inquiry_stats` | Xem và thống kê khách đăng ký tư vấn |
| `create_inquiry` | Ghi nhận khách gọi điện / nhắn fanpage |
| `export_inquiries_csv` | Xuất danh sách khách ra CSV (mở bằng Excel/Sheets), có thể lưu thẳng ra file |
| `update_inquiry_status` | Đổi trạng thái khách: mới → đã liên hệ → đã đóng |
| `create_program`, `update_program`, `hide_program` | Quản lý chương trình (mở/đóng đăng ký, giá, số chỗ…) |
| `create_course`, `update_course`, `hide_course` | Quản lý khóa học |
| `upsert_course_detail` | Giá, giá gốc, giảng viên, giáo trình (chương/bài), lợi ích — nhận `courseSlug` hoặc `courseId` |
| `add_video`, `update_video` | Quản lý thư viện video |
| `create_testimonial`, `update_testimonial` | Thêm / sửa / ẩn / đưa lên trang chủ câu chuyện học viên, gắn chương trình bằng `programSlug` |
| `upsert_core_value`, `delete_core_value` | Giá trị cốt lõi (xoá hẳn cần `confirm=true`) |

**Prompt mẫu:** `tu_van_khach_hang` (tư vấn khách), `soan_bai_fanpage` (2 phương án bài đăng), `bao_cao_tuan` (báo cáo tuần) và `cham_soc_khach_moi` (tin nhắn Zalo/SMS + câu hỏi gọi điện cho từng khách mới) — hai prompt sau cần chế độ quản trị.
**Resource:** `sunshine://company/overview`.

## Cài đặt

```bash
cd mcp && npm install
```

Biến môi trường:

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `SUNSHINE_API_URL` | `http://localhost:3001` | URL back-end (vd URL dịch vụ Render) |
| `SUNSHINE_ADMIN` | tắt | `true` để bật công cụ quản trị |
| `SUNSHINE_ADMIN_KEY` | — | Khoá quản trị, phải trùng `ADMIN_API_KEY` của back-end (bắt buộc cho công cụ quản trị) |
| `SUNSHINE_AUTH_TOKEN` | — | JWT cookie `token`, dành cho các route có `protect` |
| `SUNSHINE_TIMEOUT_MS` | `60000` | Thời gian chờ (Render Free cần ~1 phút để thức dậy) |
| `SUNSHINE_SITE_URL` | — | URL website (vd `https://sunshinecenter.vn`) để chèn link chương trình vào bài đăng |
| `SUNSHINE_CACHE_MS` | `30000` | Giữ kết quả đọc trong bộ nhớ (0 = tắt). Ghi dữ liệu sẽ xoá bộ nhớ đệm |
| `SUNSHINE_DEBUG` | tắt | `true` để ghi log từng request tới back-end ra stderr (method, đường dẫn, mã trạng thái, thời gian). Không ghi body/khoá/dữ liệu khách |
| `SUNSHINE_RETRIES` | `2` | Số lần tự thử lại khi back-end lỗi mạng / 502-504 (đang khởi động) |

### Claude Code

```bash
claude mcp add sunshine-center \
  -e SUNSHINE_API_URL=https://<back-end-cua-ban>.onrender.com \
  -e SUNSHINE_ADMIN=true \
  -- node /duong-dan/web-co-van-back-end/mcp/src/index.js
```

### Claude Desktop (`claude_desktop_config.json`)

```json
{
  "mcpServers": {
    "sunshine-center": {
      "command": "node",
      "args": ["/duong-dan/web-co-van-back-end/mcp/src/index.js"],
      "env": {
        "SUNSHINE_API_URL": "https://<back-end-cua-ban>.onrender.com",
        "SUNSHINE_ADMIN": "true"
      }
    }
  }
}
```

Chỉ bật `SUNSHINE_ADMIN` trên máy của người quản trị: các công cụ này đọc thông tin cá nhân của khách và sửa nội dung website.

## Kiểm tra đầu vào

Các tham số `id` phải là MongoDB ObjectId (24 ký tự hex, lấy từ `_id` của các tool `list_*`). Số điện thoại khi tạo đăng ký được chuẩn hoá (`+84 935.626.186` → `0935626186`) và phải là số di động 10 số hoặc số bàn 11 số của Việt Nam.

## Chế độ HTTP (deploy lên server)

Dùng khi muốn MCP chạy trên server để chatbot web/fanpage hoặc client MCP từ xa kết nối (Streamable HTTP, stateless).

```bash
SUNSHINE_API_URL=https://<back-end>.onrender.com \
SUNSHINE_HTTP_TOKEN=<chuoi-bi-mat> \
node src/index.js --http
# → POST http://127.0.0.1:3333/mcp  (kèm header Authorization: Bearer <chuoi-bi-mat>)
# → GET  http://127.0.0.1:3333/health
```

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `SUNSHINE_HTTP_PORT` / `PORT` | `3333` | Cổng (Render tự đặt `PORT`) |
| `SUNSHINE_HTTP_HOST` | `127.0.0.1` (`0.0.0.0` khi có `PORT`) | Địa chỉ lắng nghe |
| `SUNSHINE_HTTP_TOKEN` | — | Bearer token bắt buộc cho `/mcp`. **Bắt buộc khi bật `SUNSHINE_ADMIN`** — thiếu thì server không khởi động |
| `SUNSHINE_HTTP_ORIGINS` | — | Origin trình duyệt được phép gọi (phân tách dấu phẩy), vd `https://sunshinecenter.vn`. Origin lạ bị chặn 403 |

Deploy trên Render: tạo Web Service mới, Root Directory `mcp`, Build `npm install`, Start `node src/index.js --http`, thêm các biến trên.
Khuyến nghị: bản công khai cho chatbot **không** bật `SUNSHINE_ADMIN`; bản quản trị chỉ chạy trên máy bạn (stdio) hoặc đặt token mạnh.

Kết nối từ Claude Code: `claude mcp add --transport http sunshine-center https://<mcp>.onrender.com/mcp --header "Authorization: Bearer <token>"`

## Test

```bash
npm test
```

Test dựng một back-end giả và gọi MCP server qua client MCP thật (stdio và HTTP). GitHub Actions (`.github/workflows/test.yml`) chạy test back-end và MCP cho mỗi PR.

## Bảo mật back-end

Các route quản trị của back-end (tạo/sửa/xoá program, course, course-detail, testimonial, video, core-value; `GET /api/inquiries`; `PATCH /api/inquiries/:id/status`) được bảo vệ bằng middleware `requireAdmin`. Cần đặt trên Render ít nhất một trong hai biến:

| Biến (back-end) | Ý nghĩa |
|---|---|
| `ADMIN_API_KEY` | Chuỗi bí mật dài, ngẫu nhiên (vd `openssl rand -hex 32`). MCP gửi qua `SUNSHINE_ADMIN_KEY` |
| `ADMIN_EMAILS` | Danh sách email admin, phân tách bằng dấu phẩy — đăng nhập trên web bằng email này là có quyền quản trị |

Chưa đặt biến nào thì mọi route quản trị trả 503 (chặn mặc định). Form đăng ký tư vấn và các trang công khai không bị ảnh hưởng.
