/* global module, document, window, getComputedStyle */
// Dùng chung cho các script kiểm bảng (chạy trong trang: `page.evaluate(measureTables)`). Đo theo ui-guidelines 9f/9i (#340), cho cả `<table>` (DataTable) và bảng lưới cuộn ảo (WindowedTable):
// tiêu đề không viết hoa, 13px, canh như ô dữ liệu; bảng tra cứu tối đa 7 cột và không cuộn ngang ở màn ≥ 1280; chữ không tràn ô.
// Ô nhập/ô chọn trong bảng không bị co hẹp dưới 40px. Bảng nhập liệu (tiêu đề nền slate-200, kẻ ô) được phép nhiều cột hơn và cuộn ngang trong khung.
function measureTables() {
  const bad = [];
  const align = (el) => ({ start: 'left', '-webkit-center': 'center' })[getComputedStyle(el).textAlign] ?? getComputedStyle(el).textAlign;
  const grids = [...document.querySelectorAll('main [role="table"]')].map((el) => ({
    el,
    scroller: el,
    heads: [...el.querySelectorAll('[role="columnheader"]')],
    rows: [...el.querySelectorAll('[role="row"]')].slice(1).map((r) => [...r.querySelectorAll(':scope > [role="cell"]')]),
  }));
  const natives = [...document.querySelectorAll('main table, [class*="fixed"] table')].map((el) => ({
    el,
    scroller: el.parentElement,
    heads: [...el.querySelectorAll('thead th')],
    rows: [...el.querySelectorAll('tbody tr, tfoot tr')].map((r) => [...r.cells]),
  }));
  const tables = [...grids, ...natives].filter((t) => t.el.offsetParent && !t.el.closest('.print-area'));
  for (const { el, scroller, heads, rows } of tables) {
    const label = el.getAttribute('aria-label') ?? heads[0]?.textContent;
    const entry = heads[0] && getComputedStyle(heads[0]).borderRightWidth !== '0px';
    const named = heads.filter((h) => h.textContent.trim());
    if (named.length > 7 && !entry) bad.push(`"${label}" có ${named.length} cột`);
    if (window.innerWidth >= 1280 && !entry && scroller.scrollWidth > scroller.clientWidth + 1) bad.push(`"${label}" phải cuộn ngang ${scroller.scrollWidth - scroller.clientWidth}px`);
    for (const h of named) {
      const cs = getComputedStyle(h);
      if (cs.textTransform === 'uppercase' || cs.fontSize !== '13px') bad.push(`"${label}" tiêu đề "${h.textContent.trim()}" ${cs.textTransform}/${cs.fontSize}`);
    }
    for (const cells of rows.slice(0, 40)) {
      for (const f of cells.flatMap((c) => [...c.querySelectorAll('input:not([type="checkbox"]):not([type="radio"]), select')])) if (f.offsetParent && f.clientWidth < 40) bad.push(`"${label}" ô nhập "${f.getAttribute('aria-label') ?? f.id}" chỉ rộng ${f.clientWidth}px`);
      if (cells.length !== heads.length) continue;
      cells.forEach((c, i) => {
        if (align(c) !== align(heads[i])) bad.push(`"${label}" cột "${heads[i].textContent.trim()}" lệch canh ${align(heads[i])}/${align(c)}`);
        if (getComputedStyle(c).overflowX === 'visible' && c.scrollWidth > c.clientWidth + 1) bad.push(`"${label}" tràn ô "${c.textContent.trim().slice(0, 30)}"`);
      });
    }
  }
  return { count: tables.length, bad: [...new Set(bad)] };
}

module.exports = { measureTables };
