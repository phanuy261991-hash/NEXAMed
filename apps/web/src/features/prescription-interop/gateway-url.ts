/** Địa chỉ cổng phải là https (tài khoản và mật khẩu liên thông đi qua đường này); http chỉ cho máy cục bộ để thử. Khớp kiểm ở máy chủ. */
export function isValidGatewayUrl(value: string): boolean {
  const v = value.trim();
  return /^https:\/\/\S+$/i.test(v) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/\S*)?$/i.test(v);
}
