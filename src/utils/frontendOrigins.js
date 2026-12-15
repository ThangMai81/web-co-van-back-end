// FRONTEND_URL có thể là một hoặc nhiều địa chỉ, phân tách bằng dấu phẩy — tiện khi chuyển tên miền:
//   FRONTEND_URL=https://sunshine-academy.com.vn,https://www.sunshine-academy.com.vn,https://web-co-van.onrender.com
// Địa chỉ ĐẦU TIÊN là địa chỉ chính (dùng trong link email); tất cả đều được gọi API (CORS).
function frontendOrigins() {
  return (process.env.FRONTEND_URL || "")
    .split(",")
    .map((value) => value.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

function primaryFrontendUrl() {
  return frontendOrigins()[0] || "http://localhost:3000";
}

module.exports = { frontendOrigins, primaryFrontendUrl };
