# Lộ trình cải thiện MCP

Đánh dấu `[x]` khi xong. Mỗi lượt cải thiện làm 1–2 mục, kèm test.

- [x] Bộ nhớ đệm ngắn hạn + tự thử lại khi back-end Render đang "thức dậy" (lỗi mạng / 502 / 503)
- [x] Tool `search_sunshine`: tìm một lần trên chương trình, khóa học, coach, câu chuyện
- [ ] Tool `get_registration_status`: chương trình đang mở đăng ký, chỗ còn lại, số ngày tới hạn, cảnh báo sắp hết chỗ
- [ ] Chế độ HTTP (Streamable HTTP, `--http`) để deploy MCP lên server, dùng cho chatbot web/fanpage, có bảo vệ bằng token
- [ ] Công cụ quản trị câu chuyện học viên (tạo/sửa/ẩn testimonial) và giá trị cốt lõi
- [ ] Công cụ quản trị chi tiết khóa học (giá, giáo trình, giảng viên) qua `/api/course-details/:courseId`
- [ ] `export_inquiries_csv`: xuất danh sách khách ra CSV để gọi lại
- [ ] Tool `draft_social_post`: gom dữ liệu chương trình + câu chuyện để soạn bài fanpage (prompt kèm dữ liệu)
- [ ] GitHub Actions chạy `npm test` cho thư mục mcp/
- [ ] Kiểm tra đầu vào chặt hơn (ObjectId, số điện thoại VN) và thông báo lỗi tiếng Việt rõ ràng
- [ ] Prompt `cham_soc_khach_moi`: soạn tin nhắn gọi lại cho từng khách mới
- [ ] Logging tuỳ chọn (`SUNSHINE_DEBUG`) ra stderr

## Cần người dùng đồng ý (chưa làm)
- Thêm đăng nhập/phân quyền admin cho các route ghi và `GET /api/inquiries` ở back-end
- Thêm route back-end cập nhật trạng thái đăng ký tư vấn → tool `update_inquiry_status`
