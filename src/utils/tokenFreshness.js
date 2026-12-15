// Sau khi đặt lại mật khẩu, mọi phiên đăng nhập cũ (JWT phát hành trước thời điểm đổi) phải mất hiệu lực:
// nếu tài khoản từng bị lộ, kẻ gian không còn giữ được phiên 7 ngày.
// iat của JWT tính theo giây; passwordChangedAt được lùi 1 giây khi ghi để token cấp ngay sau đó vẫn hợp lệ.
function issuedBeforePasswordChange(decoded, user) {
  if (!user?.passwordChangedAt || typeof decoded?.iat !== "number") return false;
  return decoded.iat * 1000 < user.passwordChangedAt.getTime();
}

module.exports = { issuedBeforePasswordChange };
