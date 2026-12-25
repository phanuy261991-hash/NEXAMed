/** Token hệ thống tiêm chủng quốc gia: hiệu lực 6 giờ, hai lần lấy cách nhau ít nhất 15 phút (Quyết định 96/QĐ-PB). Hàm thuần, nơi gọi truyền `now`. */
const TOKEN_TTL_MS = 6 * 60 * 60_000;
/** Lấy token mới sớm hơn hạn, tránh hết hạn giữa lúc gửi. */
const REFRESH_BEFORE_MS = 10 * 60_000;
const MIN_LOGIN_GAP_MS = 15 * 60_000;

export function immunizationTokenUsable(issuedAt: Date | null, now: Date): boolean {
  return issuedAt !== null && now.getTime() - issuedAt.getTime() < TOKEN_TTL_MS - REFRESH_BEFORE_MS;
}

/** Lúc sớm nhất được đăng nhập lại; `null` = được ngay. */
export function immunizationNextLoginAt(issuedAt: Date | null, now: Date): Date | null {
  if (!issuedAt) return null;
  const at = new Date(issuedAt.getTime() + MIN_LOGIN_GAP_MS);
  return at > now ? at : null;
}
