import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const css = readFileSync(new URL('./index.css', import.meta.url), 'utf8');
const WEIGHTS = [400, 500, 600];
const SUBSETS = ['latin', 'latin-ext', 'vietnamese'];

describe('Font Be Vietnam Pro đóng gói trong app (chốt 30/11/2026)', () => {
  it('index.css nạp đủ 3 độ đậm và đặt làm font mặc định (font-sans)', () => {
    for (const w of WEIGHTS) expect(css).toContain(`@import '@fontsource/be-vietnam-pro/${w}.css';`);
    expect(css).toMatch(/--font-sans:\s*'Be Vietnam Pro',/);
  });

  it('gói font có đủ tệp woff2 của mọi bộ chữ (latin, latin-ext, vietnamese) cho từng độ đậm — thiếu bộ vietnamese thì dấu tiếng Việt rơi về font hệ thống', () => {
    const root = dirname(require.resolve('@fontsource/be-vietnam-pro/package.json'));
    for (const w of WEIGHTS) {
      for (const subset of SUBSETS) expect(existsSync(join(root, 'files', `be-vietnam-pro-${subset}-${w}-normal.woff2`))).toBe(true);
    }
  });

  it('không dùng font tải từ Internet (LAN on-prem không có mạng)', () => {
    expect(css).not.toMatch(/fonts\.googleapis|fonts\.gstatic/);
  });
});
