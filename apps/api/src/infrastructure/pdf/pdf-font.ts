import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { MS15_FONT_FAMILY } from '@nexamed/core';

const FONT_MARKER = '/*nexamed-pdf-font*/';

/** Gói font + các mặt chữ nhúng vào PDF. Be Vietnam Pro: chữ thường và chữ đậm (HTML dựng PDF chỉ dùng hai mức; 700 rơi về mặt 600). */
const PDF_FONTS = {
  beVietnamPro: { packageName: '@fontsource/be-vietnam-pro', faces: ['400', '600'] },
  /** Cùng độ rộng chữ với Times New Roman, có tiếng Việt — chỉ cho biểu mẫu Bộ Y tế (MS 15/BV-01, docs/DECISIONS.md #348). */
  tinos: { packageName: '@fontsource/tinos', faces: ['400', '400-italic', '700', '700-italic'] },
} as const;
export type PdfFontId = keyof typeof PDF_FONTS;

/** Bộ chữ không dùng tới (Tinos có cả Cyrillic, Hy Lạp, Do Thái) — bỏ để HTML không phình. */
const SUBSETS = /-(?:vietnamese|latin-ext|latin)-\d/;

const cachedCss = new Map<PdfFontId, string>();

/**
 * CSS `@font-face` với tệp woff2 NHÚNG THẲNG (data URI) — Chromium trên máy chủ Linux/Docker không có các font này, và PDF phải ra đúng font ở MỌI máy/hình thức triển
 * khai, không phụ thuộc font cài trên máy. Đọc từ gói `@fontsource/*` (có sẵn các bộ chữ kèm `unicode-range`), bỏ bản woff dự phòng. Dựng một lần rồi nhớ lại.
 */
export function buildPdfFontCss(font: PdfFontId = 'beVietnamPro'): string {
  const cached = cachedCss.get(font);
  if (cached !== undefined) return cached;
  const { packageName, faces } = PDF_FONTS[font];
  const root = dirname(require.resolve(`${packageName}/package.json`));
  const css = faces
    .flatMap((face) => readFileSync(join(root, `${face}.css`), 'utf8').match(/(?:\/\*[^*]*\*\/\s*)?@font-face\s*{[^}]*}/g) ?? [])
    .filter((rule) => SUBSETS.test(rule))
    .map((rule) =>
      rule.replace(/url\(\.\/files\/([\w-]+\.woff2)\) format\('woff2'\),\s*url\(\.\/files\/[\w-]+\.woff\) format\('woff'\)/g, (_m, file: string) => {
        const base64 = readFileSync(join(root, 'files', file)).toString('base64');
        return `url(data:font/woff2;base64,${base64}) format('woff2')`;
      }),
    )
    .join('\n');
  if (/url\(\.\//.test(css)) throw new Error('CSS font của PDF còn đường dẫn tương đối chưa nhúng.');
  cachedCss.set(font, css);
  return css;
}

/** Chèn font nhúng vào đầu `<head>` của HTML dựng PDF (không có `<head>` thì chèn lên đầu). HTML đã có font nhúng thì giữ nguyên; Tinos chỉ chèn khi CSS của HTML dùng tới. */
export function injectPdfFontCss(html: string): string {
  if (html.includes(FONT_MARKER)) return html;
  const needsTinos = html.includes(`font-family: ${MS15_FONT_FAMILY}`);
  const style = `<style>${FONT_MARKER}${buildPdfFontCss()}${needsTinos ? buildPdfFontCss('tinos') : ''}</style>`;
  return /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (head) => `${head}${style}`) : `${style}${html}`;
}
