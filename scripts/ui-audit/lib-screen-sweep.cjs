/* global module, document, window, getComputedStyle */
// Dùng chung cho các script kiểm từng màn: giữ NGUYÊN trạng thái đang mở (tab, hộp thoại, dữ liệu giả lập), đổi lần lượt 10 cỡ màn hình (ui-guidelines mục 15) và đo:
// trang tràn ngang, chữ tràn ô hoặc bị cắt không có tooltip, nút/ô nhập ra ngoài màn, hộp thoại tràn, bảng phải cuộn ngang ở màn ≥ 1280, font khác Be Vietnam Pro, độ đậm > 600, chữ < 11px.
// Cách dùng: `const problems = await sweepScreens(page, { shotDir, name })` → mảng chuỗi mô tả lỗi, rỗng là đạt.
const path = require('path');

const VIEWPORTS = [[768, 1024], [1024, 768], [1280, 720], [1366, 657], [1440, 900], [1536, 730], [1920, 969], [2560, 1300], [3440, 1440], [3840, 2160]];
const SHOT_WIDTHS = [768, 1024, 1280, 1920, 3440];

function measure() {
  const out = [];
  const w = window.innerWidth;
  const h = window.innerHeight;
  const dialogs = [...document.querySelectorAll('[role="dialog"]')].filter((d) => d.getBoundingClientRect().width > 0);
  const root = dialogs.at(-1) ?? [...document.querySelectorAll('main')].at(-1);
  const name = (el) => (el.innerText || el.value || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1) out.push(`trang tràn ngang ${document.documentElement.scrollWidth - document.documentElement.clientWidth}px`);
  // Hộp thoại: phần tử có role="dialog" có thể là lớp phủ; khung thật là phần tử con có nền trắng.
  for (const d of dialogs) {
    const box = [d, ...d.querySelectorAll('*')].find((e) => getComputedStyle(e).backgroundColor === 'rgb(255, 255, 255)');
    const r = box?.getBoundingClientRect();
    if (r && (r.left < 0 || r.right > w + 1 || r.top < 0 || r.bottom > h + 1)) out.push(`hộp thoại ra ngoài màn (${Math.round(r.left)},${Math.round(r.top)})–(${Math.round(r.right)},${Math.round(r.bottom)})`);
  }
  const scroller = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (/(auto|scroll)/.test(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth + 1) return p;
    return null;
  };
  /** Khung `overflow: hidden` gần nhất cắt mất mép phải của nút/ô nhập (bỏ qua khung cuộn được). */
  const clipped = (el, r) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX;
      if (/(auto|scroll)/.test(o)) return false;
      if (/(hidden|clip)/.test(o)) return r.right > p.getBoundingClientRect().right + 2;
    }
    return false;
  };
  for (const el of root.querySelectorAll('*')) {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (cs.visibility === 'hidden' || r.width < 2 || r.height < 2 || el.closest('svg, .sr-only, .print-area, .translate-x-full')) continue; // .translate-x-full = khung trượt đang đóng, nằm ngoài màn
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    const field = /^(INPUT|TEXTAREA)$/.test(el.tagName) && !/checkbox|radio/.test(el.type);
    if (own || field) {
      const font = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim();
      if (font !== 'Be Vietnam Pro' && !/mono/i.test(font)) out.push(`font ${font}: "${name(el)}"`);
      if (Number(cs.fontWeight) > 600) out.push(`độ đậm ${cs.fontWeight}: "${name(el)}"`);
      if (parseFloat(cs.fontSize) < 11) out.push(`chữ ${cs.fontSize}: "${name(el)}"`);
    }
    if (own && cs.overflowX === 'hidden' && el.scrollWidth > el.clientWidth + 1 && !el.closest('[title]')) out.push(`chữ bị cắt, không tooltip: "${name(el)}"`);
    if (/^(cell|columnheader)$/.test(el.getAttribute('role') ?? '') && cs.overflowX === 'visible' && el.scrollWidth > el.clientWidth + 1) out.push(`chữ tràn ô ${el.scrollWidth - el.clientWidth}px: "${name(el)}"`);
    if (/^(BUTTON|INPUT|A)$/.test(el.tagName) && (r.right > w + 1 || r.left < -1) && !scroller(el)) out.push(`${el.tagName.toLowerCase()} ra ngoài màn: "${name(el)}"`);
    if (/^(BUTTON|INPUT|SELECT)$/.test(el.tagName) && clipped(el, r)) out.push(`${el.tagName.toLowerCase()} bị khung cắt mất mép phải: "${name(el)}"`);
    if (el.tagName === 'BUTTON' && own && cs.whiteSpace !== 'nowrap' && r.height > 60 && !el.closest('[role="cell"]')) out.push(`nút bị xuống dòng: "${name(el)}"`);
    if (el.getAttribute('role') === 'table' && w >= 1280 && el.parentElement.scrollWidth > el.parentElement.clientWidth + 1) out.push(`bảng "${el.getAttribute('aria-label')}" phải cuộn ngang ở màn ≥ 1280`);
  }
  return [...new Set(out)];
}

async function sweepScreens(page, { shotDir, name }) {
  const before = page.viewportSize();
  const problems = [];
  for (const [width, height] of VIEWPORTS) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(180);
    for (const p of await page.evaluate(measure)) problems.push(`${width}×${height}: ${p}`);
    if (shotDir && SHOT_WIDTHS.includes(width)) await page.screenshot({ path: path.join(shotDir, `co-${name}-${width}.png`) });
  }
  await page.setViewportSize(before);
  await page.waitForTimeout(180);
  return problems;
}

module.exports = { sweepScreens, VIEWPORTS };
