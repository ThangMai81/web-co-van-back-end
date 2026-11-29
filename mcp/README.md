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
| `search_sunshine` | Tìm một lần trên chương trình, khóa học, coach, câu chuyện (không phân biệt dấu) |
| `recommend_offerings` | Từ mối quan tâm của khách, gợi ý chương trình / khóa học / coach |

**Quản trị (chỉ bật khi `SUNSHINE_ADMIN=true`)**

| Tool | Việc làm |
|---|---|
| `list_inquiries`, `inquiry_stats` | Xem và thống kê khách đăng ký tư vấn |
| `create_inquiry` | Ghi nhận khách gọi điện / nhắn fanpage |
| `create_program`, `update_program`, `hide_program` | Quản lý chương trình (mở/đóng đăng ký, giá, số chỗ…) |
| `create_course`, `update_course` | Quản lý khóa học |
| `add_video`, `update_video` | Quản lý thư viện video |

**Prompt mẫu:** `tu_van_khach_hang` (tư vấn khách), `bao_cao_tuan` (báo cáo tuần, cần chế độ quản trị).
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
| `SUNSHINE_AUTH_TOKEN` | — | JWT cookie `token`, dành cho các route có `protect` |
| `SUNSHINE_TIMEOUT_MS` | `60000` | Thời gian chờ (Render Free cần ~1 phút để thức dậy) |
| `SUNSHINE_CACHE_MS` | `30000` | Giữ kết quả đọc trong bộ nhớ (0 = tắt). Ghi dữ liệu sẽ xoá bộ nhớ đệm |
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

## Test

```bash
npm test
```

Test dựng một back-end giả và gọi MCP server qua client MCP thật (stdio).

## Lưu ý bảo mật về back-end

Khi làm MCP này, phát hiện các route ghi/xoá và `GET /api/inquiries` của back-end **không yêu cầu đăng nhập**: ai biết URL cũng đọc được danh sách khách (tên, SĐT, email) và sửa được chương trình, khóa học, video. Nên thêm middleware `protect` + kiểm tra quyền admin cho các route này. Khi đó, đặt `SUNSHINE_AUTH_TOKEN` để MCP tiếp tục hoạt động.

Back-end hiện chưa có route cập nhật trạng thái đăng ký tư vấn (`new → contacted → closed`); khi có, có thể thêm tool `update_inquiry_status`.
