# Lộ trình cải thiện MCP

Đánh dấu `[x]` khi xong. Mỗi lượt cải thiện làm 1–2 mục, kèm test.

- [x] Bộ nhớ đệm ngắn hạn + tự thử lại khi back-end Render đang "thức dậy" (lỗi mạng / 502 / 503)
- [x] Tool `search_sunshine`: tìm một lần trên chương trình, khóa học, coach, câu chuyện
- [x] Tool `get_registration_status`: chương trình đang mở đăng ký, chỗ còn lại, số ngày tới hạn, cảnh báo sắp hết chỗ
- [x] Chế độ HTTP (Streamable HTTP, `--http`) để deploy MCP lên server, dùng cho chatbot web/fanpage, có bảo vệ bằng token
- [x] Công cụ quản trị câu chuyện học viên (tạo/sửa/ẩn testimonial) và giá trị cốt lõi
- [x] Công cụ quản trị chi tiết khóa học (giá, giáo trình, giảng viên) qua `/api/course-details/:courseId`
- [x] `export_inquiries_csv`: xuất danh sách khách ra CSV để gọi lại
- [x] Tool `draft_social_post`: gom dữ liệu chương trình + câu chuyện để soạn bài fanpage (prompt kèm dữ liệu)
- [x] GitHub Actions chạy `npm test` cho thư mục mcp/
- [x] Kiểm tra đầu vào chặt hơn (ObjectId, số điện thoại VN) và thông báo lỗi tiếng Việt rõ ràng
- [x] Prompt `cham_soc_khach_moi` (+ tool `prepare_followups`): soạn tin nhắn gọi lại cho từng khách mới
- [x] Logging tuỳ chọn (`SUNSHINE_DEBUG`) ra stderr

## Thay đổi back-end (người dùng đã đồng ý, 2026-11-29)
- [x] Middleware `requireAdmin` (ADMIN_API_KEY / ADMIN_EMAILS) cho các route ghi và `GET /api/inquiries`
- [x] Route `PATCH /api/inquiries/:id/status` → tool `update_inquiry_status`
