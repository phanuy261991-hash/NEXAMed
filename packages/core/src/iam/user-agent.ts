/**
 * Tên trình duyệt + hệ điều hành rút gọn từ `User-Agent` cho "Lịch sử đăng nhập" (docs/DECISIONS.md #306 bổ sung): "Chrome 142 · Windows". Chỉ để NHẬN DIỆN máy khi
 * IP không xác định, không dùng cho bảo mật. Thứ tự kiểm quan trọng: Edge/Opera/Chrome iOS đều mang cả chữ "Chrome" hoặc "Safari" trong chuỗi.
 */

const BROWSERS: { name: string; pattern: RegExp }[] = [
  { name: 'Edge', pattern: /\bEdg(?:e|A|iOS)?\/(\d+)/ },
  { name: 'Opera', pattern: /\bOPR\/(\d+)/ },
  { name: 'Firefox', pattern: /\b(?:Firefox|FxiOS)\/(\d+)/ },
  { name: 'Chrome', pattern: /\b(?:Headless)?(?:Chrome|CriOS)\/(\d+)/ },
  { name: 'Safari', pattern: /\bVersion\/(\d+)[^]*\bSafari\// },
];

const SYSTEMS: { name: string; pattern: RegExp }[] = [
  { name: 'iPhone', pattern: /\biPhone\b/ },
  { name: 'iPad', pattern: /\biPad\b/ },
  { name: 'Android', pattern: /\bAndroid\b/ },
  { name: 'Windows', pattern: /\bWindows\b/ },
  { name: 'macOS', pattern: /\bMac OS X\b|\bMacintosh\b/ },
  { name: 'ChromeOS', pattern: /\bCrOS\b/ },
  { name: 'Linux', pattern: /\bLinux\b|\bX11\b/ },
];

/** "Chrome 142 · Windows"; chỉ có một vế thì trả vế đó; không nhận ra gì (hoặc rỗng) thì `null`. */
export function describeUserAgent(userAgent: string | null | undefined): string | null {
  if (!userAgent) return null;
  let browser: string | null = null;
  for (const b of BROWSERS) {
    const match = b.pattern.exec(userAgent);
    if (match) {
      browser = `${b.name} ${match[1]}`;
      break;
    }
  }
  const system = SYSTEMS.find((s) => s.pattern.test(userAgent))?.name ?? null;
  const parts = [browser, system].filter((p): p is string => p !== null);
  return parts.length > 0 ? parts.join(' · ') : null;
}
