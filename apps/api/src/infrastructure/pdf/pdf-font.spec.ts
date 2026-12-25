import { describe, expect, it } from 'vitest';
import { MS15_CSS } from '@nexamed/core';
import { buildPdfFontCss, injectPdfFontCss } from './pdf-font';

describe('Font nhúng vào PDF (Be Vietnam Pro)', () => {
  it('CSS nhúng đủ 2 độ đậm × 3 bộ chữ bằng data URI, không tải tệp ngoài', () => {
    const css = buildPdfFontCss();
    expect(css.match(/@font-face/g)).toHaveLength(6);
    for (const weight of [400, 600]) expect(css).toContain(`font-weight: ${weight};`);
    for (const subset of ['vietnamese', 'latin-ext', 'latin']) expect(css).toContain(`be-vietnam-pro-${subset}-400-normal`);
    expect(css.match(/url\(data:font\/woff2;base64,/g)).toHaveLength(6);
    expect(css).not.toMatch(/url\(\.|url\(https?:|\.woff\)/);
    expect(css).toContain('U+1EA0-1EF9'); // bộ vietnamese có unicode-range: thiếu thì dấu tiếng Việt rơi về font khác
  });

  it('Tinos (mẫu MS 15/BV-01): 4 mặt chữ × 3 bộ chữ, bỏ Cyrillic/Hy Lạp/Do Thái; chỉ chèn khi HTML dùng tới', () => {
    const css = buildPdfFontCss('tinos');
    expect(css.match(/@font-face/g)).toHaveLength(12);
    expect(css.match(/url\(data:font\/woff2;base64,/g)).toHaveLength(12);
    expect(css.match(/font-style: italic/g)).toHaveLength(6);
    expect(css).toContain('U+1EA0-1EF9');
    expect(css).not.toMatch(/U\+0400|U\+0590|url\(\./);
    expect(injectPdfFontCss('<head></head><p>a</p>')).not.toContain("'Tinos'");
    expect(injectPdfFontCss(`<head><style>${MS15_CSS}</style></head>`)).toContain("font-family: 'Tinos'");
  });

  it('chèn vào <head> một lần, HTML không có <head> thì chèn lên đầu', () => {
    const once = injectPdfFontCss('<html><head><title>x</title></head><body>a</body></html>');
    expect(once).toMatch(/^<html><head><style>\/\*nexamed-pdf-font\*\//);
    expect(injectPdfFontCss(once)).toBe(once);
    expect(injectPdfFontCss('<p>a</p>').startsWith('<style>/*nexamed-pdf-font*/')).toBe(true);
  });
});
