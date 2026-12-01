import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const FONT_MARKER = '/*nexamed-pdf-font*/';

/** Độ đậm nhúng vào PDF: chữ thường và chữ đậm (HTML dựng PDF chỉ dùng hai mức; 700 rơi về mặt 600). */
const PDF_FONT_WEIGHTS = [400, 600] as const;

let cachedCss: string | null = null;

/**
 * CSS `@font-face` của Be Vietnam Pro với tệp woff2 NHÚNG THẲNG (data URI) — Chromium trên máy chủ Linux/Docker không có font này, và PDF phải ra đúng font
 * ở MỌI máy/hình thức triển khai, không phụ thuộc font cài trên máy. Đọc từ gói `@fontsource/be-vietnam-pro` (có sẵn các bộ chữ latin/latin-ext/vietnamese kèm
 * `unicode-range`), bỏ bản woff dự phòng. Dựng một lần rồi nhớ lại.
 */
export function buildPdfFontCss(): string {
  if (cachedCss !== null) return cachedCss;
  const root = dirname(require.resolve('@fontsource/be-vietnam-pro/package.json'));
  const css = PDF_FONT_WEIGHTS.map((weight) => {
    const source = readFileSync(join(root, `${weight}.css`), 'utf8');
    return source.replace(/url\(\.\/files\/([\w-]+\.woff2)\) format\('woff2'\),\s*url\(\.\/files\/[\w-]+\.woff\) format\('woff'\)/g, (_m, file: string) => {
      const base64 = readFileSync(join(root, 'files', file)).toString('base64');
      return `url(data:font/woff2;base64,${base64}) format('woff2')`;
    });
  }).join('\n');
  if (/url\(\.\//.test(css)) throw new Error('CSS font của PDF còn đường dẫn tương đối chưa nhúng.');
  cachedCss = css;
  return css;
}

/** Chèn font nhúng vào đầu `<head>` của HTML dựng PDF (không có `<head>` thì chèn lên đầu). HTML đã có font nhúng thì giữ nguyên. */
export function injectPdfFontCss(html: string): string {
  if (html.includes(FONT_MARKER)) return html;
  const style = `<style>${FONT_MARKER}${buildPdfFontCss()}</style>`;
  return /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (head) => `${head}${style}`) : `${style}${html}`;
}
